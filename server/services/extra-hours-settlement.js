import mongoose from 'mongoose';
import AcademicTerm from '../models/academic-term.js';
import DeferredCharge from '../models/deferred-charge.js';
import ExtraHoursRequest from '../models/extra-hours-request.js';
import Payment from '../models/payment.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import WalletTransaction from '../models/wallet-transaction.js';
import AppError from '../utils/app-error.js';
import { isExtraHoursPayable, PAYABLE_SETTLEMENT_STATUSES } from '../utils/extra-hours-activation.js';
import { isProbation, priceExtraHours } from '../utils/extra-hours-pricing.js';
import { makeReference, nextInstallment } from '../utils/financial-records.js';
import {
  notifyDeferredChargeCancelled,
  notifyDeferredChargeConfirmed,
  notifyFinancialReversalRequested,
  notifyPaymentFailed,
  notifyPaymentSucceeded,
  notifyRefundIssued,
} from '../utils/notifications.js';
import { createCheckoutSession, expireCheckoutSession, getCheckoutSession } from '../utils/payment-gateway.js';
import { releaseSeats } from '../utils/seats.js';
import { isDeadlineOpen } from '../validators/catalogue-validators.js';

// Shared by the payment (student) and financial-record (staff) controllers, reqs 88-102 and 127.
// There are no transactions: every step is one conditional update, undone if a later step fails.

const egp = (amount) => `EGP ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const clientUrl = () => process.env.CLIENT_URL || 'http://127.0.0.1:5173';

// ---------------------------------------------------------------------------- loading and DTOs

const populateRecord = (query) => query
  .populate('studentId', 'studentId fullName email advisorId')
  .populate({
    path: 'requestId',
    select: 'courses termId requestedBy status settlementStatus',
    populate: [{ path: 'courses.courseId', select: 'code name' }, { path: 'termId', select: 'season academicYear' }],
  })
  .populate('reversal.requestedBy', 'fullName')
  .populate('reversal.decidedBy', 'fullName');

const asPayment = (record) => ({ ...record, kind: 'Payment' });
const asDeferredCharge = (record) => ({ ...record, kind: 'Deferred charge' });

// Payments and deferred charges are two collections; a financial record is either one
export const findFinancialRecords = async ({ paymentFilter, deferredFilter }) => {
  const [payments, deferredCharges] = await Promise.all([
    paymentFilter ? populateRecord(Payment.find(paymentFilter)).lean() : [],
    deferredFilter ? populateRecord(DeferredCharge.find(deferredFilter)).lean() : [],
  ]);
  return [...payments.map(asPayment), ...deferredCharges.map(asDeferredCharge)]
    .sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt) || String(left._id).localeCompare(String(right._id)));
};

export const findFinancialRecord = async (id, filter = {}) => {
  const payment = await populateRecord(Payment.findOne({ _id: id, ...filter })).lean();
  if (payment) return asPayment(payment);
  const deferredCharge = await populateRecord(DeferredCharge.findOne({ _id: id, ...filter })).lean();
  return deferredCharge ? asDeferredCharge(deferredCharge) : null;
};

const isLive = (record) => (record.kind === 'Payment' ? record.status === 'Paid' : record.status === 'Deferred to Next Installment');

// List, detail, receipt and export all use this shape
export const financialRecordDto = (record) => {
  const isPayment = record.kind === 'Payment';
  const request = record.requestId;
  const { items, totalHours } = priceExtraHours(request.courses.map((course) => ({
    id: String(course.courseId._id),
    code: course.courseId.code,
    name: course.courseId.name,
    creditHours: course.creditHours,
    isRepeated: course.isRepeated,
    pricePerHour: course.pricePerHour,
  })));
  const reversal = record.reversal;
  return {
    id: String(record._id),
    kind: record.kind,
    reference: record.reference,
    gatewayReference: isPayment ? record.gatewayReference : null,
    student: { studentId: record.studentId.studentId, fullName: record.studentId.fullName, email: record.studentId.email },
    request: {
      id: String(request._id),
      term: { season: request.termId.season, academicYear: request.termId.academicYear },
      courses: items,
      totalHours,
      settlementStatus: request.settlementStatus,
    },
    amount: record.amount,
    settlementOption: isPayment ? 'Pay Now' : 'Next Installment',
    method: isPayment ? record.method : null,
    installment: isPayment ? null : { season: record.installment.season, academicYear: record.installment.academicYear },
    status: record.status,
    // Req 98: the date that matters for the record
    date: isPayment ? record.paidAt ?? record.createdAt : record.confirmedAt,
    reversal: reversal && {
      requestedBy: reversal.requestedBy?.fullName ?? null,
      requestedAt: reversal.requestedAt,
      note: reversal.note,
      decidedBy: reversal.decidedBy?.fullName ?? null,
      decidedAt: reversal.decidedAt,
      responseNote: reversal.responseNote,
    },
    // Req 102: a cancellation was asked for and the charge can still be refunded or cancelled
    canReverse: Boolean(reversal && !reversal.decidedAt && isLive(record)),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
};

// ---------------------------------------------------------------------------- shared steps

const pushHistory = (status, actor, note) => ({ history: { status, actor, note, at: new Date() } });

// Req 90: the one place an approved request leaves Awaiting Payment Choice (or Failed)
const claimRequest = (requestId, settlementOption, settlementStatus, actor, note) => ExtraHoursRequest.findOneAndUpdate(
  { _id: requestId, status: 'Approved', settlementStatus: { $in: PAYABLE_SETTLEMENT_STATUSES } },
  { $set: { settlementOption, settlementStatus }, $push: pushHistory(settlementStatus, actor, note) },
  { returnDocument: 'after' },
).lean();

const writePaymentEvent = (request, state) => StudentWorkflowEvent.create({
  studentId: request.studentId, termId: request.termId, scope: 'paymentChoice', referenceId: String(request._id), state,
});

const installmentLabel = (installment) => `the ${installment.season} ${installment.academicYear} installment`;

// Req 91-92: paying or deferring adds the approved courses to any unprocessed advising schedule for that term
const activateExtraHours = async (request, eventState) => {
  const updated = await StudentSchedule.findOneAndUpdate(
    { studentId: request.studentId, termId: request.termId, status: { $ne: 'Processed' } },
    { $addToSet: { courseIds: { $each: request.courses.map(({ courseId }) => courseId) } }, $inc: { __v: 1 } },
  );
  if (!updated) {
    throw new AppError(409, 'An unprocessed advising schedule for this term is required before extra hours can be activated');
  }
  await writePaymentEvent(request, eventState);
};

// Req 90-93: the request must be the student's own, approved and still unsettled, before the advising deadline
export const loadPayableRequest = async (student, requestId) => {
  if (student.studentType !== 'Advising') throw new AppError(403, 'Extra hours are only available to advising students');
  const request = await ExtraHoursRequest.findById(requestId).select('studentId termId courses status settlementStatus settlementOption').lean();
  if (!request) throw new AppError(404, 'Extra-hours request not found');
  if (String(request.studentId) !== String(student._id)) throw new AppError(403, 'This extra-hours request belongs to another student');
  if (!isExtraHoursPayable(request)) {
    throw new AppError(409, request.status === 'Approved'
      ? `This request is already settled (${request.settlementStatus})`
      : 'Only an approved extra-hours request can be paid');
  }
  const term = await AcademicTerm.findById(request.termId).select('season academicYear advisingDeadline').lean();
  // Req 91-92: settling adds courses to the advising schedule, so it closes with advising
  if (!term || !isDeadlineOpen(term.advisingDeadline)) throw new AppError(409, 'The advising period for this term is closed');
  if (isProbation(student)) throw new AppError(409, 'Probation students cannot receive extra hours');
  // Match revoke: a Processed schedule cannot receive courses; refuse before charging
  const schedule = await StudentSchedule.findOne({ studentId: student._id, termId: request.termId }).select('status').lean();
  if (!schedule) throw new AppError(409, 'An advising schedule for this term is required before settling extra hours');
  if (schedule.status === 'Processed') {
    throw new AppError(409, "The student's schedule is already processed. Reopen it before settling extra hours");
  }
  return { request, term, amount: priceExtraHours(request.courses).totalCost };
};

const newPayment = async (fields) => {
  const _id = new mongoose.Types.ObjectId();
  try {
    return await Payment.create({ _id, reference: makeReference('PAY', _id), ...fields });
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, 'A payment for this request is already in progress');
    throw error;
  }
};

const creditWallet = async (studentId, amount, reference) => {
  const wallet = await Student.findOneAndUpdate({ _id: studentId }, { $inc: { walletBalance: amount } }, { returnDocument: 'after' })
    .select('walletBalance').lean();
  await WalletTransaction.create({ studentId, type: 'credit', amount, reference, balanceAfter: wallet.walletBalance });
};

// ---------------------------------------------------------------------------- student actions

// Req 91: pay from the wallet. Only one payment per request can be in progress (unique index).
export const payFromWallet = async (student, { request, amount }) => {
  if (student.walletBalance < amount) {
    throw new AppError(409, `Your wallet balance (${egp(student.walletBalance)}) is less than the amount due (${egp(amount)})`);
  }
  const payment = await newPayment({ studentId: student._id, termId: request.termId, requestId: request._id, method: 'Wallet', amount });
  const wallet = await Student.findOneAndUpdate(
    { _id: student._id, walletBalance: { $gte: amount } },
    { $inc: { walletBalance: -amount } },
    { returnDocument: 'after' },
  ).select('walletBalance').lean();
  if (!wallet) {
    await Payment.deleteOne({ _id: payment._id });
    throw new AppError(409, 'Your wallet balance is less than the amount due');
  }
  const claimed = await claimRequest(request._id, 'Pay Now', 'Paid', student._id, `Paid from the wallet (${payment.reference})`);
  if (!claimed) {
    await Student.updateOne({ _id: student._id }, { $inc: { walletBalance: amount } });
    await Payment.deleteOne({ _id: payment._id });
    throw new AppError(409, 'This request was settled in the meantime');
  }
  const walletReference = `Payment ${payment.reference}: extra-hours request ${request._id}`;
  await WalletTransaction.create({
    studentId: student._id, type: 'debit', amount, reference: walletReference, balanceAfter: wallet.walletBalance,
  });
  await Payment.updateOne({ _id: payment._id }, { $set: { status: 'Paid', paidAt: new Date() } });
  try {
    await activateExtraHours(claimed, 'Resolved');
  } catch (error) {
    await Payment.deleteOne({ _id: payment._id });
    await WalletTransaction.deleteOne({ studentId: student._id, reference: walletReference });
    await Student.updateOne({ _id: student._id }, { $inc: { walletBalance: amount } });
    await ExtraHoursRequest.updateOne(
      { _id: request._id, settlementStatus: 'Paid' },
      { $set: { settlementOption: null, settlementStatus: 'Awaiting Payment Choice' }, $pop: { history: 1 } },
    );
    throw error;
  }
  // Req 117: the student hears that the payment succeeded and the hours are active
  await notifyPaymentSucceeded({ student, amount, method: 'wallet', link: `/my-payments/${payment._id}` });
  return payment._id;
};

// Req 92: add the amount to the next installment. It activates the hours at once and charges nothing now.
export const deferRequest = async (student, { request, term, amount }) => {
  if (await Payment.exists({ requestId: request._id, status: 'Pending' })) {
    throw new AppError(409, 'A payment for this request is already in progress');
  }
  const claimed = await claimRequest(request._id, 'Next Installment', 'Deferred to Next Installment', student._id, 'Added to the next installment.');
  if (!claimed) throw new AppError(409, 'This request was settled in the meantime');
  const installment = nextInstallment(term);
  const _id = new mongoose.Types.ObjectId();
  try {
    await DeferredCharge.create({
      _id, studentId: student._id, termId: request.termId, requestId: request._id, amount,
      installment, reference: makeReference('DEF', _id), confirmedAt: new Date(),
    });
  } catch (error) {
    await ExtraHoursRequest.updateOne(
      { _id: request._id, settlementStatus: 'Deferred to Next Installment' },
      { $set: { settlementOption: request.settlementOption, settlementStatus: request.settlementStatus }, $pop: { history: 1 } },
    );
    throw error;
  }
  try {
    await activateExtraHours(claimed, 'Deferred to Next Installment');
  } catch (error) {
    await DeferredCharge.deleteOne({ _id });
    await ExtraHoursRequest.updateOne(
      { _id: request._id, settlementStatus: 'Deferred to Next Installment' },
      { $set: { settlementOption: null, settlementStatus: 'Awaiting Payment Choice' }, $pop: { history: 1 } },
    );
    throw error;
  }
  // Req 117: the student hears that the charge was deferred and the hours are active
  await notifyDeferredChargeConfirmed({
    student, amount, installment: installmentLabel(installment), link: `/my-payments/${_id}`,
  });
  return _id;
};

// Req 91, 93: start (or retry) a gateway payment and send the student to the gateway
export const startGatewayPayment = async (student, { request, amount }) => {
  const payment = await newPayment({ studentId: student._id, termId: request.termId, requestId: request._id, method: 'Gateway', amount });
  const returnTo = `${clientUrl()}/my-payments/${payment._id}`;
  let session;
  try {
    const courses = await ExtraHoursRequest.findById(request._id).populate('courses.courseId', 'code').select('courses').lean();
    session = await createCheckoutSession({
      paymentId: String(payment._id),
      studentId: String(student._id),
      amount,
      description: `Diwan extra hours: ${courses.courses.map(({ courseId }) => courseId.code).join(', ')}`,
      successUrl: `${returnTo}?return=done`,
      cancelUrl: `${returnTo}?return=cancel`,
    });
  } catch (error) {
    await Payment.deleteOne({ _id: payment._id });
    console.error(error);
    throw new AppError(502, 'The payment gateway is not available right now. Try again later or pay from your wallet.');
  }
  await Payment.updateOne({ _id: payment._id }, { $set: { gatewaySessionId: session.sessionId } });
  return { paymentId: payment._id, checkoutUrl: session.checkoutUrl };
};

// Req 91: the gateway took the money; activate the hours, or return the money if the request was settled another way
const finishPaidGatewayPayment = async (payment, gatewayReference) => {
  const paid = await Payment.findOneAndUpdate(
    { _id: payment._id, status: 'Pending' },
    { $set: { status: 'Paid', paidAt: new Date(), gatewayReference } },
    { returnDocument: 'after' },
  ).lean();
  if (!paid) return;
  const claimed = await claimRequest(payment.requestId, 'Pay Now', 'Paid', payment.studentId, `Paid through the payment gateway (${payment.reference})`);
  if (!claimed) {
    await Payment.updateOne({ _id: payment._id }, { $set: { status: 'Refunded' } });
    await creditWallet(payment.studentId, payment.amount, `Refund ${payment.reference}: the request was already settled`);
    await notifyRefundIssued({ student: payment.studentId, amount: payment.amount, reason: 'settled', link: `/my-payments/${payment._id}` });
    return;
  }
  try {
    await activateExtraHours(claimed, 'Resolved');
  } catch (error) {
    // Gateway already took the money; put it in the wallet and reopen the request if the schedule cannot take the courses
    await Payment.updateOne({ _id: payment._id }, { $set: { status: 'Refunded' } });
    await ExtraHoursRequest.updateOne(
      { _id: payment.requestId, settlementStatus: 'Paid' },
      {
        $set: { settlementOption: null, settlementStatus: 'Awaiting Payment Choice' },
        $pop: { history: 1 },
      },
    );
    await creditWallet(payment.studentId, payment.amount, `Refund ${payment.reference}: the advising schedule could not take the courses`);
    await notifyRefundIssued({ student: payment.studentId, amount: payment.amount, reason: 'notActivated', link: `/my-payments/${payment._id}` });
    throw error;
  }
  await notifyPaymentSucceeded({
    student: payment.studentId, amount: payment.amount, method: 'the payment gateway', link: `/my-payments/${payment._id}`,
  });
};

// Req 93: a declined payment marks the request Failed so the student can retry; a cancelled one leaves it as it was
const finishUnpaidGatewayPayment = async (payment, status) => {
  const closed = await Payment.findOneAndUpdate({ _id: payment._id, status: 'Pending' }, { $set: { status } }).lean();
  if (!closed || status !== 'Failed') return;
  await ExtraHoursRequest.updateOne(
    { _id: payment.requestId, status: 'Approved', settlementStatus: { $in: PAYABLE_SETTLEMENT_STATUSES } },
    { $set: { settlementOption: 'Pay Now', settlementStatus: 'Failed' }, $push: pushHistory('Failed', payment.studentId, `The gateway payment ${payment.reference} failed.`) },
  );
  // Req 117: a failed payment tells the student they were not charged and can retry
  await notifyPaymentFailed({ student: payment.studentId, amount: payment.amount, link: `/my-payments/${payment._id}` });
};

// Reads the gateway's answer for a pending gateway payment. With cancelIfOpen, an unfinished checkout is closed first.
export const syncGatewayPayment = async (paymentId, { cancelIfOpen = false } = {}) => {
  const payment = await Payment.findById(paymentId).lean();
  if (payment?.status !== 'Pending' || payment.method !== 'Gateway') return;
  if (!payment.gatewaySessionId) {
    if (cancelIfOpen) await finishUnpaidGatewayPayment(payment, 'Cancelled');
    return;
  }
  if (cancelIfOpen) await expireCheckoutSession(payment.gatewaySessionId);
  const session = await getCheckoutSession(payment.gatewaySessionId);
  if (session.status === 'paid') await finishPaidGatewayPayment(payment, session.reference);
  else if (session.status === 'failed') await finishUnpaidGatewayPayment(payment, 'Failed');
  else if (session.status === 'expired') await finishUnpaidGatewayPayment(payment, 'Cancelled');
};

// Req 93: before a new attempt or a deferral, settle an earlier gateway checkout the student left unfinished.
// Returns true when there was one, because the request may be paid now.
export const closeOpenGatewayPayment = async (requestId) => {
  const pending = await Payment.findOne({ requestId, status: 'Pending', method: 'Gateway' }).select('_id').lean();
  if (pending) await syncGatewayPayment(pending._id, { cancelIfOpen: true });
  return Boolean(pending);
};

// ---------------------------------------------------------------------------- staff actions

// Req 95-96, 102: Advisors act for students assigned to them or requests they made
export const isAdvisorOf = (user, record) => user.role !== 'advisor'
  || String(record.studentId.advisorId) === String(user._id)
  || String(record.requestId.requestedBy) === String(user._id);

// Req 95, 102: the request must exist and be in the user's scope
export const loadScopedRequest = async (user, requestId) => {
  const request = await ExtraHoursRequest.findById(requestId).populate('studentId', 'advisorId').select('studentId requestedBy').lean();
  if (!request) throw new AppError(404, 'Extra-hours request not found');
  if (!isAdvisorOf(user, { studentId: request.studentId, requestId: request })) {
    throw new AppError(403, 'This request belongs to a student assigned to another advisor');
  }
  return request;
};

// Req 102: the Advisor asks for the paid or deferred charge of an approved request to be reversed
export const requestReversal = async (advisor, requestId, note) => {
  await loadScopedRequest(advisor, requestId);
  const [record] = await findFinancialRecords({
    paymentFilter: { requestId, status: 'Paid' },
    deferredFilter: { requestId, status: 'Deferred to Next Installment' },
  });
  if (!record) throw new AppError(409, 'This request has no paid or deferred charge to cancel');
  const Model = record.kind === 'Payment' ? Payment : DeferredCharge;
  const updated = await Model.findOneAndUpdate(
    { _id: record._id, status: record.status, reversal: null },
    { $set: { reversal: { requestedBy: advisor._id, requestedAt: new Date(), note } } },
  ).lean();
  if (!updated) throw new AppError(409, 'A cancellation was already requested for this charge');
  // Req 120: every Coordinator is asked to refund the payment or cancel the deferred charge
  await notifyFinancialReversalRequested({
    student: record.studentId,
    kind: record.kind === 'Payment' ? 'refund' : 'cancellation',
    amount: record.amount,
    link: `/financial-records/${record._id}`,
  });
  return record._id;
};

// Req 102: the courses can only come out while the student's schedule is not processed yet
const assertRevocable = async (record) => {
  const schedule = await StudentSchedule.findOne({ studentId: record.studentId._id, termId: record.requestId.termId._id }).select('status').lean();
  if (schedule?.status === 'Processed') {
    throw new AppError(409, "The student's schedule is already processed. Reopen it before reversing this charge");
  }
};

// Req 102: take the extra-hours courses (and any groups assigned for them) back out of the schedule
const revokeExtraHours = async (record) => {
  const courseIds = record.requestId.courses.map(({ courseId }) => String(courseId._id));
  const schedule = await StudentSchedule.findOne({ studentId: record.studentId._id, termId: record.requestId.termId._id, status: { $ne: 'Processed' } })
    .select('slotIds').lean();
  if (!schedule) return;
  const slots = await Slot.find({ _id: { $in: schedule.slotIds } }).populate('offeringId', 'courseId').select('offeringId').lean();
  const slotIds = slots.filter((slot) => courseIds.includes(String(slot.offeringId?.courseId))).map(({ _id }) => _id);
  const updated = await StudentSchedule.findOneAndUpdate(
    { _id: schedule._id, status: { $ne: 'Processed' } },
    { $pull: { courseIds: { $in: courseIds }, slotIds: { $in: slotIds } }, $inc: { __v: 1 } },
  );
  if (updated) await releaseSeats(slotIds);
};

// Req 102: refund a paid charge to the wallet, or cancel an unpaid deferred one. Only the first click succeeds.
export const reverseCharge = async (actor, id, responseNote) => {
  const record = await findFinancialRecord(id);
  if (!record) throw new AppError(404, 'Financial record not found');
  if (!record.reversal) throw new AppError(409, 'Only a charge whose cancellation was requested can be reversed');
  await assertRevocable(record);

  const isPayment = record.kind === 'Payment';
  const Model = isPayment ? Payment : DeferredCharge;
  const status = isPayment ? 'Refunded' : 'Cancelled';
  const reversed = await Model.findOneAndUpdate(
    { _id: record._id, status: isPayment ? 'Paid' : 'Deferred to Next Installment', 'reversal.decidedAt': null },
    { $set: { status, 'reversal.decidedBy': actor._id, 'reversal.decidedAt': new Date(), 'reversal.responseNote': responseNote } },
  ).lean();
  if (!reversed) throw new AppError(409, isPayment ? 'This payment was already refunded' : 'This deferred charge was already cancelled');

  if (isPayment) await creditWallet(record.studentId._id, record.amount, `Refund ${record.reference}: extra-hours request ${record.requestId._id}`);
  const request = await ExtraHoursRequest.findOneAndUpdate(
    { _id: record.requestId._id },
    { $set: { settlementStatus: status }, $push: pushHistory(status, actor._id, responseNote || record.reversal.note) },
    { returnDocument: 'after' },
  ).lean();
  await revokeExtraHours(record);
  await writePaymentEvent(request, 'Resolved');
  // Req 117: the student hears that the money was returned, or that the deferred charge was removed
  if (isPayment) await notifyRefundIssued({ student: record.studentId, amount: record.amount, link: `/my-payments/${record._id}` });
  else await notifyDeferredChargeCancelled({ student: record.studentId, amount: record.amount, link: `/my-payments/${record._id}` });
  return record._id;
};
