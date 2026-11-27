import AcademicTerm from '../models/academic-term.js';
import AdvisingReminder from '../models/advising-reminder.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import DeferredCharge from '../models/deferred-charge.js';
import ExitExamRequest from '../models/exit-exam-request.js';
import ExtraHoursRequest from '../models/extra-hours-request.js';
import GraduationPlan from '../models/graduation-plan.js';
import MandatoryCourseRemoval from '../models/mandatory-course-removal.js';
import Notification from '../models/notification.js';
import Payment from '../models/payment.js';
import SemesterGpa from '../models/semester-gpa.js';
import Slot from '../models/slot.js';
import SlotChangeRequest from '../models/slot-change-request.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import SwapRequest from '../models/swap-request.js';
import User from '../models/user.js';
import { dueReminder, REMINDER_DAYS, summarizeOpenSchedules } from '../utils/advising-reminders.js';
import { priceExtraHours } from '../utils/extra-hours-pricing.js';
import { describePairingClash, findPairingClash } from '../utils/lecture-pairing.js';
import { MESSAGES } from '../utils/notification-messages.js';
import { schedulePage } from '../utils/notifications.js';
import { previousSemester } from '../utils/probation.js';

// Reqs 5, 117-121: one in-app notification for every seeded action that would notify, built from the
// real record with the app's wording and linked to that record's page. Swap and lifecycle seeds write
// their own schedule/swap rows first; this pass skips duplicates and fills everything else.
// Important notifications are NOT emailed here — seed only writes Notification (+ AdvisingReminder
// claims for req 121) so the first server start does not blast SMTP. Live API actions still email.

const ASSER_ID = '64-18105';
const slotPopulate = { path: 'offeringId', select: 'courseId', populate: { path: 'courseId', select: 'code' } };
const codeOf = (slot) => slot?.offeringId?.courseId?.code ?? 'your course';
const groupLabel = (slot) => `${slot.type} group ${slot.groupNumber}`;
const person = (user) => ({ fullName: user.fullName, studentId: user.studentId });
const installmentLabel = ({ season, academicYear }) => `the ${season} ${academicYear} installment`;
const methodLabel = (method) => (method === 'Wallet' ? 'wallet' : 'the payment gateway');
const studentPage = (user) => `/students/${encodeURIComponent(user.studentId)}`;
const notifyKey = (userId, message, link) => `${userId}\0${message}\0${link ?? ''}`;

export const seedNotifications = async () => {
  const docs = [];
  const seen = new Set(
    (await Notification.find().select('userId message link').lean())
      .map(({ userId, message, link }) => notifyKey(userId, message, link)),
  );

  const add = (user, content, link, at) => {
    if (!user?.isActive || !content?.message) return;
    const key = notifyKey(user._id, content.message, link);
    if (seen.has(key)) return;
    seen.add(key);
    const createdAt = new Date(at ?? Date.now());
    docs.push({
      userId: user._id, message: content.message, link, isRead: docs.length % 3 === 2,
      createdAt, updatedAt: createdAt,
    });
  };

  const [coordinators, advisors] = await Promise.all([
    Coordinator.find({ isActive: true }).lean(),
    Advisor.find({ inAdvisingSystem: true, isActive: true }).lean(),
  ]);
  const advisorById = new Map(advisors.map((advisor) => [String(advisor._id), advisor]));
  const toCoordinators = (content, link, at) => coordinators.forEach((c) => add(c, content, link, at));
  const advisorOf = async (record) => User.findById(record.requestedBy ?? record.createdBy).select('fullName').lean();
  const assignedAdvisor = (student) => (student?.advisorId ? advisorById.get(String(student.advisorId)) : null);

  // Req 117: advising schedule lifecycle (skip rows lifecycle/swap seeds already wrote)
  for (const schedule of await StudentSchedule.find({ status: { $in: ['Ready for Student Review', 'Processed'] } })
    .populate('studentId').lean()) {
    const owner = schedule.studentId;
    if (owner?.studentType !== 'Advising') continue;
    if (schedule.status === 'Ready for Student Review' || schedule.status === 'Processed') {
      add(owner, MESSAGES.scheduleReadyForReview(), schedulePage(schedule.termId), schedule.updatedAt);
    }
    if (schedule.status === 'Processed') {
      add(owner, MESSAGES.scheduleProcessed(), schedulePage(schedule.termId), schedule.updatedAt);
    }
    for (const entry of schedule.reopenHistory ?? []) {
      add(owner, MESSAGES.scheduleReopened({ reason: entry.reason }), schedulePage(schedule.termId), entry.reopenedAt);
    }
  }

  // Req 117 / 119: slot-change decisions and withdrawals
  for (const request of await SlotChangeRequest.find({ status: { $in: ['Approved', 'Rejected'] } })
    .populate('studentId')
    .populate({ path: 'currentSlotId', populate: slotPopulate })
    .populate('replacementSlotId')
    .lean()) {
    const owner = request.studentId;
    add(owner, MESSAGES.slotChangeDecided({
      decision: request.status,
      courseCode: codeOf(request.currentSlotId),
      replacement: request.replacementSlotId ? groupLabel(request.replacementSlotId) : null,
      responseNote: request.responseNote,
    }), '/slot-change-requests', request.decidedAt ?? request.updatedAt);
  }
  for (const request of await SlotChangeRequest.find({ status: 'Withdrawn' })
    .populate('studentId')
    .populate({ path: 'currentSlotId', populate: slotPopulate })
    .lean()) {
    const courseCode = codeOf(request.currentSlotId);
    const owner = request.studentId;
    add(owner, MESSAGES.slotChangeWithdrawnByStudent({ courseCode }), '/slot-change-requests', request.updatedAt);
    const advisor = assignedAdvisor(owner);
    if (advisor) {
      add(advisor, MESSAGES.slotChangeWithdrawn({ student: person(owner), courseCode }),
        `/slot-change-requests/${request._id}`, request.updatedAt);
    }
  }

  // Req 117: extra-hours decisions
  for (const request of await ExtraHoursRequest.find({ status: { $in: ['Approved', 'Rejected'] } })
    .populate('studentId').lean()) {
    const { totalHours, totalCost } = priceExtraHours(request.courses);
    add(request.studentId, MESSAGES.extraHoursDecided({
      decision: request.status, hours: totalHours, total: totalCost, responseNote: request.responseNote,
    }), `/my-extra-hours-requests/${request._id}`, request.decidedAt ?? request.updatedAt);
  }

  // Req 117: payments and refunds; advisor hears successful payments in-app only
  for (const payment of await Payment.find({ status: { $in: ['Paid', 'Refunded', 'Failed'] } })
    .populate('studentId').lean()) {
    const owner = payment.studentId;
    if (payment.status === 'Failed') {
      add(owner, MESSAGES.paymentFailed({ amount: payment.amount }), `/my-payments/${payment._id}`, payment.createdAt);
      continue;
    }
    const paid = { amount: payment.amount, method: methodLabel(payment.method) };
    add(owner, MESSAGES.paymentSucceeded(paid), `/my-payments/${payment._id}`, payment.paidAt ?? payment.createdAt);
    const advisor = assignedAdvisor(owner);
    if (advisor) {
      add(advisor, MESSAGES.studentPaidForAdvisor({ student: person(owner), ...paid }),
        studentPage(owner), payment.paidAt ?? payment.createdAt);
    }
    if (payment.status === 'Refunded') {
      add(owner, MESSAGES.refundIssued({ amount: payment.amount }),
        `/my-payments/${payment._id}`, payment.reversal?.decidedAt ?? payment.updatedAt);
    }
  }

  // Req 117: deferred charges (and cancellations)
  for (const charge of await DeferredCharge.find().populate('studentId').lean()) {
    const owner = charge.studentId;
    const values = { amount: charge.amount, installment: installmentLabel(charge.installment) };
    add(owner, MESSAGES.deferredChargeConfirmed(values), `/my-payments/${charge._id}`, charge.confirmedAt);
    const advisor = assignedAdvisor(owner);
    if (advisor) {
      add(advisor, MESSAGES.studentDeferredForAdvisor({ student: person(owner), ...values }),
        studentPage(owner), charge.confirmedAt);
    }
    if (charge.status === 'Cancelled') {
      add(owner, MESSAGES.deferredChargeCancelled({ amount: charge.amount }),
        `/my-payments/${charge._id}`, charge.reversal?.decidedAt ?? charge.updatedAt);
    }
  }

  // Req 117, 113: graduation-plan decisions — student + submitter. A Draft is only openable by the
  // student's current Advisor after reassignment (reqs 14, 106), so the submitter's Open link is
  // omitted when they no longer own the student; the current Advisor gets the plan link instead.
  const notifyPlanDecision = async (plan, decision, at) => {
    const submitter = await User.findById(plan.createdBy).lean();
    const currentId = plan.studentId?.advisorId;
    const stillOwns = currentId && String(plan.createdBy) === String(currentId);
    const planLink = `/graduation-plans/${plan._id}`;
    add(submitter, MESSAGES.graduationPlanDecided({
      student: person(plan.studentId), decision, responseNote: plan.responseNote,
    }), stillOwns || decision === 'Accepted' ? planLink : null, at);
    if (decision === 'Rejected' && currentId && !stillOwns) {
      const current = advisorById.get(String(currentId));
      add(current, MESSAGES.graduationPlanDecided({
        student: person(plan.studentId), decision, responseNote: plan.responseNote,
      }), planLink, at);
    }
  };
  for (const plan of await GraduationPlan.find({ status: 'Accepted' }).populate('studentId').lean()) {
    add(plan.studentId, MESSAGES.graduationPlanAccepted(), '/my-graduation-plan', plan.decidedAt);
    await notifyPlanDecision(plan, 'Accepted', plan.decidedAt);
  }
  for (const plan of await GraduationPlan.find({ status: 'Draft', 'history.action': 'Rejected' })
    .populate('studentId').lean()) {
    const at = plan.decidedAt ?? plan.updatedAt;
    add(plan.studentId, MESSAGES.graduationPlanReturned(), null, at);
    await notifyPlanDecision(plan, 'Rejected', at);
  }

  // Req 117: exit-exam decisions
  for (const request of await ExitExamRequest.find({ status: { $in: ['Approved', 'Rejected'] } })
    .populate('courseId', 'code').populate('studentId').lean()) {
    add(request.studentId, MESSAGES.exitExamDecided({
      decision: request.status, courseCode: request.courseId.code, responseNote: request.responseNote,
    }), '/my-exit-exam-requests', request.decidedAt ?? request.updatedAt);
  }

  // Req 118: probation warnings already marked as sent (in-app only here; live recording emails)
  const warnedGpas = await SemesterGpa.find({ probationWarningSentAt: { $ne: null } }).lean();
  const gpasByStudent = new Map();
  for (const row of await SemesterGpa.find({ studentId: { $in: warnedGpas.map((g) => g.studentId) } }).lean()) {
    const key = String(row.studentId);
    gpasByStudent.set(key, [...(gpasByStudent.get(key) ?? []), row]);
  }
  for (const warned of warnedGpas) {
    const owner = await Student.findById(warned.studentId).lean();
    const previous = previousSemester(gpasByStudent.get(String(warned.studentId)) ?? [], warned);
    if (owner && previous) {
      add(owner, MESSAGES.probationWarning({ previous, current: warned }),
        `/academic-history/${encodeURIComponent(owner.studentId)}`, warned.probationWarningSentAt);
    }
  }

  // Req 30, 117: Asser's first group (swap seed owns his later swap notifications; keep story order)
  const asser = await Student.findOne({ studentId: ASSER_ID }).lean();
  const asserSchedule = asser && await StudentSchedule.findOne({
    studentId: asser._id, status: 'Processed', templateId: { $ne: null },
  }).populate('templateId', 'termId major semester lectureGroup tutorialGroup').lean();
  if (asserSchedule) {
    const groupFields = 'termId major semester lectureGroup tutorialGroup';
    const firstRequest = await SwapRequest.findOne({ studentId: asser._id, termId: asserSchedule.termId })
      .sort({ createdAt: 1 }).populate('currentTemplateId', groupFields).lean();
    const term = await AcademicTerm.findById(asserSchedule.termId).select('termStart').lean();
    const assignedAt = new Date(Math.min(
      term.termStart.getTime(),
      (firstRequest?.createdAt ?? asserSchedule.createdAt).getTime() - 86400000,
    ));
    add(asser, MESSAGES.studyGroupAssigned({ group: firstRequest?.currentTemplateId ?? asserSchedule.templateId }),
      schedulePage(asserSchedule.termId), assignedAt);
  }

  // Req 119: advisor assignments (every history entry for advisors still in the system)
  for (const student of await Student.find({ studentType: 'Advising', isActive: true }).lean()) {
    for (const entry of student.advisorHistory ?? []) {
      const advisor = advisorById.get(String(entry.advisorId));
      if (advisor) {
        add(advisor, MESSAGES.advisorAssigned({ student: person(student) }),
          studentPage(student), entry.assignedAt);
      }
    }
  }

  // Req 119: pending slot-change requests need the assigned advisor's review
  for (const request of await SlotChangeRequest.find({ status: 'Pending' })
    .populate('studentId')
    .populate({ path: 'currentSlotId', populate: slotPopulate })
    .lean()) {
    const owner = request.studentId;
    const advisor = assignedAdvisor(owner);
    if (advisor) {
      add(advisor, MESSAGES.slotChangeSubmitted({ student: person(owner), courseCode: codeOf(request.currentSlotId) }),
        `/slot-change-requests/${request._id}`, request.createdAt);
    }
  }

  // Req 120: every pending coordinator action (all active coordinators)
  for (const plan of await GraduationPlan.find({ status: 'Submitted' }).populate('studentId').lean()) {
    toCoordinators(
      MESSAGES.graduationPlanSubmitted({ student: person(plan.studentId), advisor: await advisorOf(plan) }),
      `/graduation-plans/${plan._id}`, plan.submittedAt,
    );
  }
  for (const request of await ExitExamRequest.find({ status: 'Pending' })
    .populate('studentId').populate('courseId', 'code').lean()) {
    toCoordinators(
      MESSAGES.exitExamRequested({
        student: person(request.studentId), advisor: await advisorOf(request), courseCode: request.courseId.code,
      }),
      `/exit-exam-requests/${request._id}`, request.createdAt,
    );
  }
  for (const removal of await MandatoryCourseRemoval.find({ status: 'Pending' })
    .populate('studentId').populate('courseId', 'code').lean()) {
    toCoordinators(
      MESSAGES.mandatoryRemovalRequested({
        student: person(removal.studentId), advisor: await advisorOf(removal), courseCode: removal.courseId.code,
      }),
      `/mandatory-course-removals/${removal._id}`, removal.createdAt,
    );
  }
  for (const request of await ExtraHoursRequest.find({ status: 'Pending' }).populate('studentId').lean()) {
    toCoordinators(
      MESSAGES.extraHoursRequested({
        student: person(request.studentId), advisor: await advisorOf(request),
        hours: priceExtraHours(request.courses).totalHours,
      }),
      `/extra-hours-requests/${request._id}`, request.createdAt,
    );
  }
  const waitingReversal = { 'reversal.requestedAt': { $ne: null }, 'reversal.decidedAt': null };
  for (const [kind, model] of [['refund', Payment], ['cancellation', DeferredCharge]]) {
    for (const record of await model.find(waitingReversal).populate('studentId').lean()) {
      toCoordinators(
        MESSAGES.financialReversalRequested({ student: person(record.studentId), kind, amount: record.amount }),
        `/financial-records/${record._id}`, record.reversal.requestedAt,
      );
    }
  }

  // Req 121: in-app deadline reminders from open schedules; claim AdvisingReminder so the hourly
  // job (and first server start) does not email everyone for the same reminder.
  // Seed every REMINDER_DAYS wording (7/3/1) for the open Spring term; only the currently due
  // reminder matches today's calendar, the others are historical samples with claimed rows.
  let reminderClaims = 0;
  for (const term of await AcademicTerm.find().lean()) {
    const due = dueReminder(term.advisingDeadline);
    if (!due && term.season !== 'Spring') continue;
    const students = await Student.find({ studentType: 'Advising', isActive: true })
      .select('fullName studentId advisorId').sort({ fullName: 1, studentId: 1 }).lean();
    const schedules = await StudentSchedule.find({
      termId: term._id, studentId: { $in: students.map((s) => s._id) },
    }).select('studentId status').lean();
    const { open, byAdvisor, unassigned } = summarizeOpenSchedules(students, schedules);
    if (open.length === 0) continue;
    const variants = term.season === 'Spring'
      ? REMINDER_DAYS.map((daysBefore) => ({ daysBefore, days: daysBefore }))
      : (due ? [due] : []);
    for (const { daysBefore, days } of variants) {
      const reminder = { term, days, deadline: term.advisingDeadline };
      const at = new Date(new Date(term.advisingDeadline).getTime() - daysBefore * 86400000);
      for (const [advisorId, advisorStudents] of byAdvisor) {
        const advisor = advisorById.get(String(advisorId));
        if (!advisor || advisorStudents.length === 0) continue;
        add(advisor, MESSAGES.advisingDeadlineForAdvisor({ ...reminder, students: advisorStudents }),
          '/students?advisor=me', at);
        try {
          await AdvisingReminder.create({ userId: advisor._id, termId: term._id, daysBefore });
          reminderClaims += 1;
        } catch (error) {
          if (error.code !== 11000) throw error;
        }
      }
      for (const coordinator of coordinators) {
        add(coordinator, MESSAGES.advisingDeadlineForCoordinator({
          ...reminder, openCount: open.length, unassignedCount: unassigned.length,
        }), '/students?studentType=Advising', at);
        try {
          await AdvisingReminder.create({ userId: coordinator._id, termId: term._id, daysBefore });
          reminderClaims += 1;
        } catch (error) {
          if (error.code !== 11000) throw error;
        }
      }
    }
  }

  // Administrator: lecture-pairing time conflict (AGENTS §6). Link opens the current Winter CSEN 502 clash
  // (not the future Winter 2027/2028 term, which has no offerings).
  const csen502 = await Course.findOne({ code: 'CSEN 502' }).select('_id').lean();
  const pairingOffering = csen502
    ? await CourseOffering.findOne({ courseId: csen502._id }).select('_id termId').lean()
    : null;
  if (pairingOffering) {
    const slots = await Slot.find({ offeringId: pairingOffering._id }).lean();
    const lecture = slots.find((slot) => slot.type === 'Lecture' && slot.groupNumber === 1);
    const tutorial = slots.find((slot) => slot.type === 'Tutorial' && slot.groupNumber === 3);
    const clash = lecture && tutorial ? findPairingClash(tutorial, lecture) : null;
    if (clash) {
      const actor = coordinators[0] ?? { fullName: 'Tarek Hosny' };
      const message = {
        message: `${actor.fullName} paired ${describePairingClash('CSEN 502', tutorial, lecture, clash)}. Please move one of these groups.`,
      };
      const link = `/lecture-pairings/${pairingOffering._id}?term=${pairingOffering.termId}`;
      for (const admin of await User.find({ role: 'admin', isActive: true }).lean()) {
        add(admin, message, link, new Date());
      }
    }
  }

  if (docs.length) await Notification.insertMany(docs, { timestamps: false });
  return `Seeded ${docs.length} notifications from seeded records`
    + (reminderClaims ? ` (claimed ${reminderClaims} advising-deadline reminders, no emails)` : '');
};
