import Coordinator from '../models/coordinator.js';
import User from '../models/user.js';
import '../models/advisor.js';
import '../models/student.js';
import { emailNotification } from './notification-emails.js';
import { MESSAGES } from './notification-messages.js';
import { notify } from './notify.js';

// Every notification of reqs 117-121 goes through this file. Each function takes the records it is
// about (a document or its _id) and returns how many people were notified. Recipients are always
// loaded here, so a caller cannot send someone else's event or reach a deactivated account.
// `link` overrides the in-app page the notification opens; pass null for none.

const RECIPIENT_FIELDS = 'fullName email isActive role studentType studentId advisorId inAdvisingSystem';
const idOf = (value) => value?._id ?? value;
const pick = (link, fallback) => (link === undefined ? fallback : link);
// The weekly schedule of one term, so a notification about next term's schedule opens that term
export const schedulePage = (termId) => (termId ? `/schedule?termId=${encodeURIComponent(String(termId))}` : '/schedule');
const studentPage = (student) => `/students/${encodeURIComponent(student.studentId)}`;

const loadUser = (value) => User.findById(idOf(value)).select(RECIPIENT_FIELDS).lean();

// Saves the in-app notification. Only an important message (one with a `subject`) is also emailed,
// through notify's email opt-in (AGENTS.md section 6, utils/notification-emails.js)
const send = async (user, { subject = null, message }, link) => {
  if (!user?.isActive) return 0;
  await notify(user._id, message, { link, email: subject });
  return 1;
};

// Req 117: a student only receives events for their own student type and their own requests
const loadStudent = async (student, studentType) => {
  const user = await loadUser(student);
  if (user?.role !== 'student' || user.studentType !== studentType) {
    console.error(`Skipped a ${studentType}-student notification for user ${idOf(student)}`);
    return null;
  }
  return user;
};

const toStudent = (studentType) => async (student, content, link) => send(await loadStudent(student, studentType), content, link);
const toNormalStudent = toStudent('Normal');
const toAdvisingStudent = toStudent('Advising');

// Req 119: the advisor currently assigned to the student, if they are still in the advising system
const toAssignedAdvisor = async (student, buildContent, link) => {
  const studentUser = await loadStudent(student, 'Advising');
  if (!studentUser?.advisorId) return 0;
  const advisor = await loadUser(studentUser.advisorId);
  if (advisor?.role !== 'advisor' || !advisor.inAdvisingSystem) return 0;
  return send(advisor, buildContent(studentUser), pick(link, studentPage(studentUser)));
};

// Req 120: every active coordinator
const toCoordinators = async (student, buildContent, link, advisor) => {
  const studentUser = await loadUser(student);
  if (studentUser?.role !== 'student') return 0;
  const advisorUser = advisor ? await loadUser(advisor) : null;
  const content = buildContent(studentUser, advisorUser ?? { fullName: 'An advisor' });
  const coordinators = await Coordinator.find({ isActive: true }).select(RECIPIENT_FIELDS).lean();
  let sent = 0;
  for (const coordinator of coordinators) sent += await send(coordinator, content, pick(link, studentPage(studentUser)));
  return sent;
};

// Req 117: normal students

// The requester gets a confirmation; students who can complete it are told without the requester's identity.
// Both are in-app only
export const notifySwapRequestOpened = async ({ requester, eligibleStudents = [], link }) => {
  let sent = await toNormalStudent(requester, MESSAGES.swapRequestOpened(), pick(link, '/swaps'));
  for (const student of eligibleStudents) {
    if (String(idOf(student)) !== String(idOf(requester))) {
      sent += await toNormalStudent(student, MESSAGES.swapIntoYourGroupOpened(), pick(link, '/swaps'));
    }
  }
  return sent;
};

// Both students learn their own new group only
export const notifySwapCompleted = async ({ requester, requesterNewGroup, completer, completerNewGroup, termId, link }) =>
  (await toNormalStudent(requester, MESSAGES.swapCompleted({ newGroup: requesterNewGroup }), pick(link, schedulePage(termId))))
  + (await toNormalStudent(completer, MESSAGES.swapCompleted({ newGroup: completerNewGroup }), pick(link, schedulePage(termId))));

export const notifySwapExpired = ({ student, link }) =>
  toNormalStudent(student, MESSAGES.swapExpired(), pick(link, '/swaps'));

// Req 30: a normal student was assigned to, or moved between, study groups
export const notifyStudyGroupAssigned = ({ student, group, fromGroup = null, link }) =>
  toNormalStudent(student, MESSAGES.studyGroupAssigned({ group, fromGroup }), pick(link, schedulePage(group.termId)));

// Req 117: advising students

export const notifyScheduleReadyForReview = ({ student, termId, link }) =>
  toAdvisingStudent(student, MESSAGES.scheduleReadyForReview(), pick(link, schedulePage(termId)));

export const notifySlotChangeDecided = ({ student, decision, courseCode, replacement, responseNote, link }) =>
  toAdvisingStudent(student, MESSAGES.slotChangeDecided({ decision, courseCode, replacement, responseNote }), pick(link, '/schedule'));

export const notifyScheduleProcessed = ({ student, termId, link }) =>
  toAdvisingStudent(student, MESSAGES.scheduleProcessed(), pick(link, schedulePage(termId)));

export const notifyScheduleReopened = ({ student, reason, termId, link }) =>
  toAdvisingStudent(student, MESSAGES.scheduleReopened({ reason }), pick(link, schedulePage(termId)));

export const notifyExtraHoursDecided = ({ student, decision, hours, total, responseNote, link }) =>
  toAdvisingStudent(student, MESSAGES.extraHoursDecided({ decision, hours, total, responseNote }), pick(link, '/my-extra-hours-requests'));

// The student's assigned advisor is also told, in-app only, once the student was notified
const alsoTellAdvisor = async (sent, student, buildContent) =>
  (sent ? sent + await toAssignedAdvisor(student, buildContent) : 0);

export const notifyPaymentSucceeded = async ({ student, amount, method, link }) => alsoTellAdvisor(
  await toAdvisingStudent(student, MESSAGES.paymentSucceeded({ amount, method }), pick(link, '/wallet')),
  student,
  (studentUser) => MESSAGES.studentPaidForAdvisor({ student: studentUser, amount, method }),
);

export const notifyPaymentFailed = ({ student, amount, link }) =>
  toAdvisingStudent(student, MESSAGES.paymentFailed({ amount }), pick(link, '/wallet'));

export const notifyDeferredChargeConfirmed = async ({ student, amount, installment, link }) => alsoTellAdvisor(
  await toAdvisingStudent(student, MESSAGES.deferredChargeConfirmed({ amount, installment }), pick(link, '/wallet')),
  student,
  (studentUser) => MESSAGES.studentDeferredForAdvisor({ student: studentUser, amount, installment }),
);

export const notifyDeferredChargeCancelled = ({ student, amount, link }) =>
  toAdvisingStudent(student, MESSAGES.deferredChargeCancelled({ amount }), pick(link, '/wallet'));

export const notifyRefundIssued = ({ student, amount, reason, link }) =>
  toAdvisingStudent(student, MESSAGES.refundIssued({ amount, reason }), pick(link, '/wallet'));

export const notifyGraduationPlanAccepted = ({ student, link = '/my-graduation-plan' }) =>
  toAdvisingStudent(student, MESSAGES.graduationPlanAccepted(), link);

// Req 113, 117: the student hears the outcome (a returned plan is a private draft again, so no link),
// and the advisor who submitted it hears the decision and the coordinator's note
export const notifyGraduationPlanDecided = async ({ student, advisor, decision, responseNote, planId }) => {
  const toStudent = decision === 'Accepted'
    ? await notifyGraduationPlanAccepted({ student })
    : await toAdvisingStudent(student, MESSAGES.graduationPlanReturned(), null);
  const [studentUser, advisorUser] = await Promise.all([loadUser(student), loadUser(advisor)]);
  if (advisorUser?.role !== 'advisor' || !studentUser) return toStudent;
  return toStudent + await send(advisorUser, MESSAGES.graduationPlanDecided({ student: studentUser, decision, responseNote }), `/graduation-plans/${planId}`);
};

export const notifyExitExamDecided = ({ student, decision, courseCode, responseNote, link }) =>
  toAdvisingStudent(student, MESSAGES.exitExamDecided({ decision, courseCode, responseNote }), pick(link, '/my-exit-exam-requests'));

// Req 118: the requirement asks for this email, so it is awaited (unlike notify's opt-in) and only a sent
// email is also shown in-app. Returns whether the email was sent, so a failed one can be retried
export const notifyProbationWarning = async ({ student, previous, current, link }) => {
  const studentUser = await loadStudent(student, 'Advising');
  if (!studentUser?.isActive) return false;
  const { subject, message } = MESSAGES.probationWarning({ previous, current });
  const page = pick(link, `/academic-history/${encodeURIComponent(studentUser.studentId)}`);
  if (!(await emailNotification(studentUser._id, subject, message, page))) return false;
  await notify(studentUser._id, message, { link: page });
  return true;
};

// Req 119: advisors

export const notifyAdvisorAssigned = async ({ advisor, student, link }) => {
  const [advisorUser, studentUser] = await Promise.all([loadUser(advisor), loadStudent(student, 'Advising')]);
  if (advisorUser?.role !== 'advisor' || !studentUser) return 0;
  return send(advisorUser, MESSAGES.advisorAssigned({ student: studentUser }), pick(link, studentPage(studentUser)));
};

export const notifySlotChangeSubmitted = ({ student, courseCode, link }) =>
  toAssignedAdvisor(student, (studentUser) => MESSAGES.slotChangeSubmitted({ student: studentUser, courseCode }), link);

// The student gets an in-app confirmation; their assigned advisor is told (in-app only)
export const notifySlotChangeWithdrawn = async ({ student, courseCode, link }) =>
  (await toAdvisingStudent(student, MESSAGES.slotChangeWithdrawnByStudent({ courseCode }), '/slot-change-requests'))
  + (await toAssignedAdvisor(student, (studentUser) => MESSAGES.slotChangeWithdrawn({ student: studentUser, courseCode }), link));

// Req 120: coordinators

export const notifyGraduationPlanSubmitted = ({ student, advisor, link }) =>
  toCoordinators(student, (studentUser, advisorUser) => MESSAGES.graduationPlanSubmitted({ student: studentUser, advisor: advisorUser }), link, advisor);

export const notifyExitExamRequested = ({ student, advisor, courseCode, link }) =>
  toCoordinators(student, (studentUser, advisorUser) => MESSAGES.exitExamRequested({ student: studentUser, advisor: advisorUser, courseCode }), link, advisor);

export const notifyMandatoryRemovalRequested = ({ student, advisor, courseCode, link }) =>
  toCoordinators(student, (studentUser, advisorUser) => MESSAGES.mandatoryRemovalRequested({ student: studentUser, advisor: advisorUser, courseCode }), link, advisor);

export const notifyExtraHoursRequested = ({ student, advisor, hours, link }) =>
  toCoordinators(student, (studentUser, advisorUser) => MESSAGES.extraHoursRequested({ student: studentUser, advisor: advisorUser, hours }), link, advisor);

// Req 121: advising-deadline reminders, sent by services/advising-reminders.js

export const notifyAdvisorOfOpenSchedules = async ({ advisor, term, days, deadline, students, link = '/students?advisor=me' }) => {
  const user = await loadUser(advisor);
  if (user?.role !== 'advisor' || !user.inAdvisingSystem || students.length === 0) return 0;
  return send(user, MESSAGES.advisingDeadlineForAdvisor({ term, days, deadline, students }), link);
};

export const notifyCoordinatorOfOpenSchedules = async ({ coordinator, term, days, deadline, openCount, unassignedCount, link = '/students?studentType=Advising' }) => {
  const user = await loadUser(coordinator);
  if (user?.role !== 'coordinator' || openCount === 0) return 0;
  return send(user, MESSAGES.advisingDeadlineForCoordinator({ term, days, deadline, openCount, unassignedCount }), link);
};

// kind: 'refund' (a paid charge) or 'cancellation' (an unpaid deferred charge), req 102
export const notifyFinancialReversalRequested = ({ student, kind, amount, link }) =>
  toCoordinators(student, (studentUser) => MESSAGES.financialReversalRequested({ student: studentUser, kind, amount }), link);
