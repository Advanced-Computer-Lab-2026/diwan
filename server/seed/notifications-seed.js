import Coordinator from '../models/coordinator.js';
import DeferredCharge from '../models/deferred-charge.js';
import ExitExamRequest from '../models/exit-exam-request.js';
import ExtraHoursRequest from '../models/extra-hours-request.js';
import GraduationPlan from '../models/graduation-plan.js';
import MandatoryCourseRemoval from '../models/mandatory-course-removal.js';
import Notification from '../models/notification.js';
import Payment from '../models/payment.js';
import SemesterGpa from '../models/semester-gpa.js';
import SlotChangeRequest from '../models/slot-change-request.js';
import Student from '../models/student.js';
import AcademicTerm from '../models/academic-term.js';
import StudentSchedule from '../models/student-schedule.js';
import SwapRequest from '../models/swap-request.js';
import User from '../models/user.js';
import { priceExtraHours } from '../utils/extra-hours-pricing.js';
import { MESSAGES } from '../utils/notification-messages.js';
import { schedulePage } from '../utils/notifications.js';
import { previousSemester } from '../utils/probation.js';

// Reqs 5, 117-121: sample notifications for the demo accounts, each built from a seeded record with the
// app's real wording, amounts and dates, and linked to that record's own page, so "Open" always shows
// it. Runs after every other seed. The swap seed writes the swap notifications, the lifecycle seed the
// schedule ones, and the server sends the advising-deadline reminders (req 121) on its first start.
// Companions hold what the rules keep off the main accounts: Omar (probation), Abdelrahman (a paid and a
// refunded charge, a returned plan), Sara Nabil (graduating: exit exam, accepted plan), the lifecycle students.
const DEMO_STUDENTS = {
  nour: '64-11872', // advising student
  asser: '64-18105', // normal student
  omar: '64-10234', // probation, schedule ready for review
  abdelrahman: '58-18101', // paid, refunded, returned graduation plan
  sara: '58-18202', // approved exit exam, accepted graduation plan
};
const ADVISOR_EMAIL = 'rania.fouad@guc.edu.eg';
const LIFECYCLE_PREFIX = /^64-190/;

const slotPopulate = { path: 'offeringId', select: 'courseId', populate: { path: 'courseId', select: 'code' } };
const codeOf = (slot) => slot?.offeringId?.courseId?.code ?? 'your course';
const groupLabel = (slot) => `${slot.type} group ${slot.groupNumber}`;
const person = (user) => ({ fullName: user.fullName, studentId: user.studentId });
const installmentLabel = ({ season, academicYear }) => `the ${season} ${academicYear} installment`;
const methodLabel = (method) => (method === 'Wallet' ? 'wallet' : 'the payment gateway');

export const seedNotifications = async () => {
  const docs = [];
  // isRead alternates so the page shows read and unread notifications
  const add = (user, content, link, at) => {
    if (!user?.isActive) return;
    const createdAt = new Date(at ?? Date.now());
    docs.push({ userId: user._id, message: content.message, link, isRead: docs.length % 3 === 2, createdAt, updatedAt: createdAt });
  };
  const student = (key) => Student.findOne({ studentId: DEMO_STUDENTS[key] }).lean();
  const [nour, asser, omar, abdelrahman, sara, advisor, coordinators] = await Promise.all([
    student('nour'), student('asser'), student('omar'), student('abdelrahman'), student('sara'),
    User.findOne({ email: ADVISOR_EMAIL }).lean(), Coordinator.find({ isActive: true }).lean(),
  ]);
  const toCoordinators = (content, link, at) => coordinators.forEach((coordinator) => add(coordinator, content, link, at));
  const advisorOf = async (record) => User.findById(record.requestedBy ?? record.createdBy).select('fullName').lean();
  const studentPage = (user) => `/students/${encodeURIComponent(user.studentId)}`;

  // Req 117: the advising student's schedule and requests
  const nourSchedule = await StudentSchedule.findOne({ studentId: nour._id, status: 'Ready for Student Review' }).lean();
  if (nourSchedule) add(nour, MESSAGES.scheduleReadyForReview(), schedulePage(nourSchedule.termId), nourSchedule.updatedAt);
  for (const request of await SlotChangeRequest.find({ studentId: { $in: [nour._id, omar._id] }, status: { $in: ['Approved', 'Rejected'] } })
    .populate({ path: 'currentSlotId', populate: slotPopulate }).populate('replacementSlotId').lean()) {
    const owner = String(request.studentId) === String(nour._id) ? nour : omar;
    add(owner, MESSAGES.slotChangeDecided({
      decision: request.status,
      courseCode: codeOf(request.currentSlotId),
      replacement: request.replacementSlotId ? groupLabel(request.replacementSlotId) : null,
      responseNote: request.responseNote,
    }), '/slot-change-requests', request.decidedAt ?? request.updatedAt);
  }
  // Req 119: a withdrawal confirms to the student and tells the assigned advisor (both in-app)
  for (const request of await SlotChangeRequest.find({ studentId: nour._id, status: 'Withdrawn' }).populate({ path: 'currentSlotId', populate: slotPopulate }).lean()) {
    const courseCode = codeOf(request.currentSlotId);
    add(nour, MESSAGES.slotChangeWithdrawnByStudent({ courseCode }), '/slot-change-requests', request.updatedAt);
    add(advisor, MESSAGES.slotChangeWithdrawn({ student: person(nour), courseCode }), `/slot-change-requests/${request._id}`, request.updatedAt);
  }
  for (const request of await ExtraHoursRequest.find({ studentId: nour._id, status: { $in: ['Approved', 'Rejected'] } }).lean()) {
    const { totalHours, totalCost } = priceExtraHours(request.courses);
    add(nour, MESSAGES.extraHoursDecided({ decision: request.status, hours: totalHours, total: totalCost, responseNote: request.responseNote }),
      `/my-extra-hours-requests/${request._id}`, request.decidedAt ?? request.updatedAt);
  }

  // Req 117: payments, a declined payment and a refund; the advisor is told of each payment in-app
  for (const payment of await Payment.find({ studentId: { $in: [nour._id, abdelrahman._id] }, status: { $in: ['Paid', 'Refunded', 'Failed'] } }).populate('studentId').lean()) {
    const owner = payment.studentId;
    if (payment.status === 'Failed') {
      add(owner, MESSAGES.paymentFailed({ amount: payment.amount }), `/my-payments/${payment._id}`, payment.createdAt);
      continue;
    }
    const paid = { amount: payment.amount, method: methodLabel(payment.method) };
    add(owner, MESSAGES.paymentSucceeded(paid), `/my-payments/${payment._id}`, payment.paidAt ?? payment.createdAt);
    add(advisor, MESSAGES.studentPaidForAdvisor({ student: person(owner), ...paid }), studentPage(owner), payment.paidAt ?? payment.createdAt);
    if (payment.status === 'Refunded') {
      add(owner, MESSAGES.refundIssued({ amount: payment.amount }), `/my-payments/${payment._id}`, payment.reversal?.decidedAt ?? payment.updatedAt);
    }
  }
  // Req 117: deferred charges, and one cancelled later by the coordinator (req 102)
  const lifecycleIds = (await Student.find({ studentId: LIFECYCLE_PREFIX, advisorId: advisor._id }).select('_id').lean()).map(({ _id }) => _id);
  for (const charge of await DeferredCharge.find({ studentId: { $in: [nour._id, ...lifecycleIds] } }).populate('studentId').lean()) {
    const values = { amount: charge.amount, installment: installmentLabel(charge.installment) };
    add(charge.studentId, MESSAGES.deferredChargeConfirmed(values), `/my-payments/${charge._id}`, charge.confirmedAt);
    add(advisor, MESSAGES.studentDeferredForAdvisor({ student: person(charge.studentId), ...values }), studentPage(charge.studentId), charge.confirmedAt);
    if (charge.status === 'Cancelled') {
      add(charge.studentId, MESSAGES.deferredChargeCancelled({ amount: charge.amount }), `/my-payments/${charge._id}`, charge.reversal?.decidedAt ?? charge.updatedAt);
    }
  }

  // Req 117, 113: a returned graduation plan; its advisor gets the coordinator's note
  for (const plan of await GraduationPlan.find({ studentId: abdelrahman._id, status: 'Draft', 'history.action': 'Rejected' }).lean()) {
    add(abdelrahman, MESSAGES.graduationPlanReturned(), null, plan.decidedAt ?? plan.updatedAt);
    add(advisor, MESSAGES.graduationPlanDecided({ student: person(abdelrahman), decision: 'Rejected', responseNote: plan.responseNote }),
      `/graduation-plans/${plan._id}`, plan.decidedAt ?? plan.updatedAt);
  }

  // Req 117, 115: the graduating student's exit-exam decision and accepted plan; the advisor hears the acceptance
  for (const request of await ExitExamRequest.find({ studentId: sara._id, status: { $in: ['Approved', 'Rejected'] } }).populate('courseId', 'code').lean()) {
    add(sara, MESSAGES.exitExamDecided({ decision: request.status, courseCode: request.courseId.code, responseNote: request.responseNote }),
      '/my-exit-exam-requests', request.decidedAt ?? request.updatedAt);
  }
  for (const plan of await GraduationPlan.find({ studentId: sara._id, status: 'Accepted' }).lean()) {
    add(sara, MESSAGES.graduationPlanAccepted(), '/my-graduation-plan', plan.decidedAt);
    add(advisor, MESSAGES.graduationPlanDecided({ student: person(sara), decision: 'Accepted', responseNote: plan.responseNote }), `/graduation-plans/${plan._id}`, plan.decidedAt);
  }

  // Req 118: the probation warning that the seeded GPA history records as sent
  const omarGpas = await SemesterGpa.find({ studentId: omar._id }).lean();
  for (const warned of omarGpas.filter((record) => record.probationWarningSentAt)) {
    const previous = previousSemester(omarGpas, warned);
    if (previous) {
      add(omar, MESSAGES.probationWarning({ previous, current: warned }), `/academic-history/${encodeURIComponent(omar.studentId)}`, warned.probationWarningSentAt);
    }
  }

  // Req 30, 117: the normal student's first group, at the start of the term and before any swap (the swap
  // notifications come from the swap seed). After a completed swap, the first group is the one it offered.
  const asserSchedule = await StudentSchedule.findOne({ studentId: asser._id, status: 'Processed', templateId: { $ne: null } })
    .populate('templateId', 'termId major semester lectureGroup tutorialGroup').lean();
  if (asserSchedule) {
    const groupFields = 'termId major semester lectureGroup tutorialGroup';
    const firstRequest = await SwapRequest.findOne({ studentId: asser._id, termId: asserSchedule.termId }).sort({ createdAt: 1 }).populate('currentTemplateId', groupFields).lean();
    const term = await AcademicTerm.findById(asserSchedule.termId).select('termStart').lean();
    const assignedAt = new Date(Math.min(term.termStart.getTime(), (firstRequest?.createdAt ?? asserSchedule.createdAt).getTime() - 86400000));
    add(asser, MESSAGES.studyGroupAssigned({ group: firstRequest?.currentTemplateId ?? asserSchedule.templateId }), schedulePage(asserSchedule.termId), assignedAt);
  }

  // Req 119: the advisor's assigned students and their pending slot-change requests
  for (const assigned of [nour, omar, abdelrahman, sara]) {
    const entry = assigned.advisorHistory?.find((item) => String(item.advisorId) === String(advisor._id));
    add(advisor, MESSAGES.advisorAssigned({ student: person(assigned) }), studentPage(assigned), entry?.assignedAt ?? assigned.createdAt);
  }
  for (const owner of [nour, omar]) {
    const pending = await SlotChangeRequest.findOne({ studentId: owner._id, status: 'Pending' }).populate({ path: 'currentSlotId', populate: slotPopulate }).lean();
    if (pending) add(advisor, MESSAGES.slotChangeSubmitted({ student: person(owner), courseCode: codeOf(pending.currentSlotId) }), `/slot-change-requests/${pending._id}`, pending.createdAt);
  }

  // Req 120: requests waiting for a coordinator, sent to every active coordinator
  for (const plan of await GraduationPlan.find({ status: 'Submitted' }).populate('studentId').lean()) {
    toCoordinators(MESSAGES.graduationPlanSubmitted({ student: person(plan.studentId), advisor: await advisorOf(plan) }), `/graduation-plans/${plan._id}`, plan.submittedAt);
  }
  for (const request of await ExitExamRequest.find({ status: 'Pending' }).populate('studentId').populate('courseId', 'code').lean()) {
    toCoordinators(MESSAGES.exitExamRequested({ student: person(request.studentId), advisor: await advisorOf(request), courseCode: request.courseId.code }),
      `/exit-exam-requests/${request._id}`, request.createdAt);
  }
  for (const removal of await MandatoryCourseRemoval.find({ status: 'Pending' }).populate('studentId').populate('courseId', 'code').lean()) {
    toCoordinators(MESSAGES.mandatoryRemovalRequested({ student: person(removal.studentId), advisor: await advisorOf(removal), courseCode: removal.courseId.code }),
      `/mandatory-course-removals/${removal._id}`, removal.createdAt);
  }
  for (const request of await ExtraHoursRequest.find({ status: 'Pending' }).populate('studentId').lean()) {
    toCoordinators(MESSAGES.extraHoursRequested({ student: person(request.studentId), advisor: await advisorOf(request), hours: priceExtraHours(request.courses).totalHours }),
      `/extra-hours-requests/${request._id}`, request.createdAt);
  }
  const waitingReversal = { 'reversal.requestedAt': { $ne: null }, 'reversal.decidedAt': null };
  for (const [kind, model] of [['refund', Payment], ['cancellation', DeferredCharge]]) {
    for (const record of await model.find(waitingReversal).populate('studentId').lean()) {
      toCoordinators(MESSAGES.financialReversalRequested({ student: person(record.studentId), kind, amount: record.amount }),
        `/financial-records/${record._id}`, record.reversal.requestedAt);
    }
  }

  // timestamps: false keeps each notification's date the same as its record's
  await Notification.insertMany(docs, { timestamps: false });
  return `Seeded ${docs.length} notifications from seeded records`;
};
