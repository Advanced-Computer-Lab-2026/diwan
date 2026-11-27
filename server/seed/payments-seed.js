import mongoose from 'mongoose';
import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import DeferredCharge from '../models/deferred-charge.js';
import ExtraHoursRequest from '../models/extra-hours-request.js';
import Payment from '../models/payment.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import WalletTransaction from '../models/wallet-transaction.js';
import { pricePerHour } from '../utils/extra-hours-pricing.js';
import { makeReference, nextInstallment } from '../utils/financial-records.js';
import { settledExtraHoursRequests } from './data/payments.js';

const at = () => new Date();
const entry = (status, actor, note = '') => ({ status, actor, note, at: at() });

// Noon Cairo, so the financial-records date filter lands on this calendar day
const recordDate = (daysAgo) => {
  const date = new Date();
  date.setUTCHours(10, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() - daysAgo);
  return date;
};

const moveWallet = async (studentId, type, amount, reference) => {
  const change = type === 'credit' ? amount : -amount;
  const student = await Student.findOneAndUpdate(
    { _id: studentId, ...(type === 'debit' && { walletBalance: { $gte: amount } }) },
    { $inc: { walletBalance: change } },
    { returnDocument: 'after' },
  ).lean();
  if (!student) throw new Error(`Payments: wallet of ${studentId} cannot cover EGP ${amount}`);
  await WalletTransaction.create({ studentId, type, amount, reference, balanceAfter: student.walletBalance });
};

// Req 91-92: mirror live settlement — put activated courses on an unprocessed Spring draft
const ensureDraftWithCourses = async (studentId, termId, courseIds) => {
  await StudentSchedule.findOneAndUpdate(
    { studentId, termId },
    { $setOnInsert: { status: 'Draft', slotIds: [] }, $addToSet: { courseIds: { $each: courseIds } } },
    { upsert: true },
  );
};

const pullCourses = async (studentId, termId, courseIds) => {
  await StudentSchedule.updateOne(
    { studentId, termId, status: { $ne: 'Processed' } },
    { $pull: { courseIds: { $in: courseIds } } },
  );
};

// Req 90-102, 127: sample payments and deferred charges in every status. Returns a one-line summary for the seed log.
export const seedPayments = async ({ coordinatorId }) => {
  const term = await AcademicTerm.findOne({ season: 'Spring' }).sort({ termStart: -1 }).lean();
  if (!term) throw new Error('Payments: no Spring term');

  for (const { studentId, courseCode, settlement, reversal, daysAgo = 0 } of settledExtraHoursRequests) {
    const when = recordDate(daysAgo);
    const student = await Student.findOne({ studentId, studentType: 'Advising' }).select('advisorId').lean();
    if (!student?.advisorId) throw new Error(`Payments: no assigned advising student ${studentId}`);
    const course = await Course.findOne({ code: courseCode }).select('creditHours').lean();
    if (!course) throw new Error(`Payments: no course ${courseCode}`);
    const isRepeated = Boolean(await AcademicRecord.exists({ studentId: student._id, courseId: course._id, result: { $in: ['failed', 'unattended'] } }));
    const price = pricePerHour(isRepeated);
    const amount = course.creditHours * price;

    const isDeferred = settlement === 'deferred';
    const isGatewayPending = settlement === 'gateway-pending';
    const settlementStatus = {
      'wallet-paid': 'Paid',
      'gateway-paid': 'Paid',
      'gateway-failed': 'Failed',
      'gateway-cancelled': 'Awaiting Payment Choice',
      'gateway-pending': 'Awaiting Payment Choice',
      deferred: 'Deferred to Next Installment',
    }[settlement];
    const request = await ExtraHoursRequest.create({
      studentId: student._id,
      termId: term._id,
      requestedBy: student.advisorId,
      courses: [{ courseId: course._id, creditHours: course.creditHours, isRepeated, pricePerHour: price }],
      note: 'The student needs one more course this term.',
      status: 'Approved',
      decidedBy: coordinatorId,
      decidedAt: at(),
      responseNote: 'Eligibility and cost confirmed.',
      settlementOption: settlement === 'gateway-cancelled' || isGatewayPending ? null : isDeferred ? 'Next Installment' : 'Pay Now',
      settlementStatus,
      history: [
        entry('Pending', student.advisorId),
        entry('Approved', coordinatorId, 'Eligibility and cost confirmed.'),
        entry('Awaiting Payment Choice', null),
        ...(settlementStatus === 'Awaiting Payment Choice' ? [] : [entry(settlementStatus, student._id)]),
      ],
    });
    const base = { studentId: student._id, termId: term._id, referenceId: String(request._id), scope: 'paymentChoice' };
    await StudentWorkflowEvent.create({ ...base, scope: 'approval', state: 'Resolved' });
    await StudentWorkflowEvent.create({ ...base, state: 'Awaiting Payment Choice' });

    const _id = new mongoose.Types.ObjectId();
    const reference = makeReference(isDeferred ? 'DEF' : 'PAY', _id);
    const shared = { _id, studentId: student._id, termId: term._id, requestId: request._id, amount, reference };
    const requestedReversal = reversal && { requestedBy: student.advisorId, requestedAt: at(), note: reversal.note };
    const activates = settlementStatus === 'Paid' || settlementStatus === 'Deferred to Next Installment';
    if (activates) await ensureDraftWithCourses(student._id, term._id, [course._id]);

    if (isDeferred) {
      await DeferredCharge.create({ ...shared, installment: nextInstallment(term), confirmedAt: when, reversal: requestedReversal });
      // Req 100: the list date is confirmedAt; keep createdAt on the same Cairo day
      await DeferredCharge.collection.updateOne({ _id }, { $set: { createdAt: when, updatedAt: when } });
      await StudentWorkflowEvent.create({ ...base, state: 'Deferred to Next Installment' });
    } else {
      const isWallet = settlement === 'wallet-paid';
      if (isWallet) await moveWallet(student._id, 'debit', amount, `Payment ${reference}: extra-hours request ${request._id}`);
      // gateway-pending: an unfinished checkout with no session, so Cancel (req 93) closes it
      const status = {
        'wallet-paid': 'Paid',
        'gateway-paid': 'Paid',
        'gateway-failed': 'Failed',
        'gateway-cancelled': 'Cancelled',
        'gateway-pending': 'Pending',
      }[settlement];
      await Payment.create({
        ...shared,
        method: isWallet ? 'Wallet' : 'Gateway',
        status,
        gatewayReference: settlement === 'gateway-paid' ? `SIM-${String(_id).slice(-8).toUpperCase()}` : null,
        paidAt: status === 'Paid' ? when : null,
        reversal: requestedReversal,
      });
      // Req 100: paid records filter on paidAt; failed and cancelled fall back to createdAt
      await Payment.collection.updateOne({ _id }, { $set: { createdAt: when, updatedAt: when } });
      if (status === 'Paid') await StudentWorkflowEvent.create({ ...base, state: 'Resolved' });
    }

    if (reversal?.decision) {
      const decided = { 'reversal.decidedBy': coordinatorId, 'reversal.decidedAt': at(), 'reversal.responseNote': reversal.responseNote };
      if (reversal.decision === 'Refunded') {
        await Payment.updateOne({ _id }, { $set: { status: 'Refunded', ...decided } });
        await moveWallet(student._id, 'credit', amount, `Refund ${reference}: extra-hours request ${request._id}`);
      } else {
        await DeferredCharge.updateOne({ _id }, { $set: { status: 'Cancelled', ...decided } });
      }
      await ExtraHoursRequest.updateOne(
        { _id: request._id },
        { $set: { settlementStatus: reversal.decision }, $push: { history: entry(reversal.decision, coordinatorId, reversal.responseNote) } },
      );
      await StudentWorkflowEvent.create({ ...base, state: 'Resolved' });
      // Req 102: reversed charges revoke the courses again
      await pullCourses(student._id, term._id, [course._id]);
    }
  }
  return `Seeded ${settledExtraHoursRequests.length} settled extra-hours requests with their payments and deferred charges`;
};
