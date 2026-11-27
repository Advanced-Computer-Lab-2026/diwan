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

const MINUTE = 60000;
const entry = (status, actor, at, note = '') => ({ status, actor, note, at });

const moveWallet = async (studentId, type, amount, reference, at) => {
  const change = type === 'credit' ? amount : -amount;
  const student = await Student.findOneAndUpdate(
    { _id: studentId, ...(type === 'debit' && { walletBalance: { $gte: amount } }) },
    { $inc: { walletBalance: change } },
    { returnDocument: 'after' },
  ).lean();
  if (!student) throw new Error(`Payments: wallet of ${studentId} cannot cover EGP ${amount}`);
  await WalletTransaction.create({ studentId, type, amount, reference, balanceAfter: student.walletBalance, createdAt: at });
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

  const timeline = [...settledExtraHoursRequests].sort((a, b) => b.daysAgo - a.daysAgo);
  for (const { studentId, courseCode, settlement, reversal, daysAgo = 0 } of timeline) {
    const when = new Date(Date.now() - daysAgo * 86400000 - 4 * MINUTE);
    const submittedAt = new Date(when.getTime() - 2 * MINUTE);
    const approvedAt = new Date(when.getTime() - MINUTE);
    const reversalRequestedAt = new Date(when.getTime() + MINUTE);
    const reversedAt = new Date(when.getTime() + 2 * MINUTE);
    const student = await Student.findOne({ studentId, studentType: 'Advising' }).select('advisorId advisorHistory').lean();
    if (!student?.advisorId) throw new Error(`Payments: no assigned advising student ${studentId}`);
    const advisor = student.advisorHistory.find(({ assignedAt, endedAt }) =>
      assignedAt <= submittedAt && (!endedAt || submittedAt < endedAt))?.advisorId;
    if (!advisor) throw new Error(`Payments: no assigned advisor for ${studentId} on ${submittedAt.toISOString()}`);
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
    const [request] = await ExtraHoursRequest.insertMany([{
      studentId: student._id,
      termId: term._id,
      requestedBy: advisor,
      courses: [{ courseId: course._id, creditHours: course.creditHours, isRepeated, pricePerHour: price }],
      note: 'The student needs one more course this term.',
      status: 'Approved',
      decidedBy: coordinatorId,
      decidedAt: approvedAt,
      createdAt: submittedAt, updatedAt: when,
      responseNote: 'Eligibility and cost confirmed.',
      settlementOption: settlement === 'gateway-cancelled' || isGatewayPending ? null : isDeferred ? 'Next Installment' : 'Pay Now',
      settlementStatus,
      history: [
        entry('Pending', advisor, submittedAt),
        entry('Approved', coordinatorId, approvedAt, 'Eligibility and cost confirmed.'),
        entry('Awaiting Payment Choice', null, approvedAt),
        ...(settlementStatus === 'Awaiting Payment Choice' ? [] : [entry(settlementStatus, student._id, when)]),
      ],
    }], { timestamps: false });
    const base = { studentId: student._id, termId: term._id, referenceId: String(request._id), scope: 'paymentChoice' };
    const event = (state, at, scope = 'paymentChoice') => StudentWorkflowEvent.create({
      ...base, scope, state, createdAt: at, updatedAt: at,
    });
    await event('Pending', submittedAt, 'approval');
    await event('Resolved', approvedAt, 'approval');
    await event('Awaiting Payment Choice', approvedAt);

    const _id = new mongoose.Types.ObjectId();
    const reference = makeReference(isDeferred ? 'DEF' : 'PAY', _id);
    const shared = { _id, studentId: student._id, termId: term._id, requestId: request._id, amount, reference };
    const requestedReversal = reversal && { requestedBy: advisor, requestedAt: reversalRequestedAt, note: reversal.note };
    const activates = settlementStatus === 'Paid' || settlementStatus === 'Deferred to Next Installment';
    if (activates) await ensureDraftWithCourses(student._id, term._id, [course._id]);

    if (isDeferred) {
      await DeferredCharge.create({ ...shared, installment: nextInstallment(term), confirmedAt: when, reversal: requestedReversal });
      // Req 100: the list date is confirmedAt; keep createdAt on the same Cairo day
      await DeferredCharge.collection.updateOne({ _id }, { $set: { createdAt: when, updatedAt: when } });
      await event('Deferred to Next Installment', when);
    } else {
      const isWallet = settlement === 'wallet-paid';
      if (isWallet) await moveWallet(student._id, 'debit', amount, `Payment ${reference}: extra-hours request ${request._id}`, when);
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
      if (status === 'Paid') await event('Resolved', when);
    }

    if (reversal?.decision) {
      const decided = { 'reversal.decidedBy': coordinatorId, 'reversal.decidedAt': reversedAt, 'reversal.responseNote': reversal.responseNote };
      if (reversal.decision === 'Refunded') {
        await Payment.updateOne({ _id }, { $set: { status: 'Refunded', ...decided, updatedAt: reversedAt } }, { timestamps: false });
        await moveWallet(student._id, 'credit', amount, `Refund ${reference}: extra-hours request ${request._id}`, reversedAt);
      } else {
        await DeferredCharge.updateOne({ _id }, { $set: { status: 'Cancelled', ...decided, updatedAt: reversedAt } }, { timestamps: false });
      }
      await ExtraHoursRequest.updateOne(
        { _id: request._id },
        { $set: { settlementStatus: reversal.decision, updatedAt: reversedAt }, $push: { history: entry(reversal.decision, coordinatorId, reversedAt, reversal.responseNote) } },
        { timestamps: false },
      );
      await event('Resolved', reversedAt);
      // Req 102: reversed charges revoke the courses again
      await pullCourses(student._id, term._id, [course._id]);
    }
  }
  return `Seeded ${settledExtraHoursRequests.length} settled extra-hours requests with their payments and deferred charges`;
};
