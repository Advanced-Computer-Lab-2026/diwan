import { groupName } from './template-rules.js';

// The wording of every notification (reqs 117-121). Each one is sent in-app and by email, so it
// returns the email subject and one plain sentence or two for the message.

const moneyFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' });
const LISTED_STUDENTS = 5;

export const formatEgp = (amount) => `EGP ${moneyFormat.format(amount)}`;
export const formatDate = (date) => dateFormat.format(new Date(date));
export const formatHours = (hours) => `${hours} credit ${hours === 1 ? 'hour' : 'hours'}`;
export const formatGroup = (group) => `${group.major} semester ${group.semester}, ${groupName(group)}`;
export const formatStudent = ({ fullName, studentId }) => `${fullName} (${studentId})`;
const withNote = (message, note) => (note ? `${message} Note: ${note}` : message);
const formatSemester = ({ season, academicYear, gpa }) => `${season} ${academicYear} (GPA ${gpa.toFixed(2)})`;
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const deadlineIn = ({ term, days, deadline }) =>
  `The advising deadline for ${term.season} ${term.academicYear} is ${days === 1 ? 'tomorrow' : `in ${days} days`} (${formatDate(deadline)}).`;
const listStudents = (students) => {
  const names = students.slice(0, LISTED_STUDENTS).map(formatStudent).join(', ');
  return students.length > LISTED_STUDENTS ? `${names}, and ${students.length - LISTED_STUDENTS} more` : names;
};

export const MESSAGES = Object.freeze({
  // Req 117: normal students
  swapRequestOpened: () => ({
    subject: 'Your Diwan swap request is open',
    message: 'Your whole-schedule swap request is open. You will be notified when another student completes it.',
  }),
  swapIntoYourGroupOpened: () => ({
    subject: 'A Diwan schedule swap is open for your group',
    message: 'A whole-schedule swap into your group is open. You can review and complete it from Schedule swaps.',
  }),
  swapCompleted: ({ newGroup }) => ({
    subject: 'Your Diwan schedule swap is complete',
    message: `Your whole-schedule swap is complete. You are now in ${formatGroup(newGroup)}, and your weekly schedule has been updated.`,
  }),
  studyGroupAssigned: ({ group, fromGroup }) => ({
    subject: 'Your Diwan group',
    message: fromGroup
      ? `You were moved from ${fromGroup} to ${formatGroup(group)}. Your new weekly schedule is ready.`
      : `You were assigned to ${formatGroup(group)}. Your weekly schedule is ready.`,
  }),

  // Req 117: advising students
  scheduleReadyForReview: () => ({
    subject: 'Your Diwan schedule is ready for review',
    message: 'Your advising schedule is ready for your review. You can request a change to one slot before it is processed.',
  }),
  slotChangeDecided: ({ decision, courseCode, replacement, responseNote }) => ({
    subject: `Your Diwan slot-change request was ${decision.toLowerCase()}`,
    message: withNote(
      decision === 'Approved'
        ? `Your slot-change request for ${courseCode} was approved.${replacement ? ` Your schedule now uses ${replacement}.` : ''}`
        : `Your slot-change request for ${courseCode} was rejected. Your schedule was not changed.`,
      responseNote,
    ),
  }),
  scheduleProcessed: () => ({
    subject: 'Your Diwan schedule was processed',
    message: 'Your advising schedule was processed and is now final. You can view and download it.',
  }),
  scheduleReopened: ({ reason }) => ({
    subject: 'Your Diwan schedule was reopened',
    message: `Your advising schedule was reopened for changes. Reason: ${reason}. You will be notified when it is ready for review again.`,
  }),
  extraHoursDecided: ({ decision, hours, total, responseNote }) => ({
    subject: `Your Diwan extra-hours request was ${decision.toLowerCase()}`,
    message: withNote(
      decision === 'Approved'
        ? `Your extra-hours request for ${formatHours(hours)} was approved. Choose to pay ${formatEgp(total)} now or add it to your next installment.`
        : `Your extra-hours request for ${formatHours(hours)} was rejected.`,
      responseNote,
    ),
  }),
  paymentSucceeded: ({ amount, method }) => ({
    subject: 'Your Diwan payment was successful',
    message: `Your payment of ${formatEgp(amount)} by ${method} was successful. Your approved extra hours and courses are now active.`,
  }),
  paymentFailed: ({ amount }) => ({
    subject: 'Your Diwan payment did not go through',
    message: `Your payment of ${formatEgp(amount)} did not go through. You were not charged, and you can try again.`,
  }),
  deferredChargeConfirmed: ({ amount, installment }) => ({
    subject: 'Your Diwan charge was added to your next installment',
    message: `${formatEgp(amount)} will be added to ${installment}. Your approved extra hours and courses are now active.`,
  }),
  deferredChargeCancelled: ({ amount }) => ({
    subject: 'Your Diwan deferred charge was cancelled',
    message: `The deferred charge of ${formatEgp(amount)} was removed from your next installment. The related extra hours were removed from your schedule.`,
  }),
  refundIssued: ({ amount }) => ({
    subject: 'Your Diwan refund was issued',
    message: `${formatEgp(amount)} was refunded to your wallet. The related extra hours were removed from your schedule.`,
  }),
  graduationPlanAccepted: () => ({
    subject: 'Your Diwan graduation plan was accepted',
    message: 'Your graduation plan was accepted. You can now view it.',
  }),
  exitExamDecided: ({ decision, courseCode, responseNote }) => ({
    subject: `Your Diwan exit-exam request was ${decision.toLowerCase()}`,
    message: withNote(
      decision === 'Approved'
        ? `Your exit-exam request for ${courseCode} was approved. The course can be covered by an exit exam in your graduation plan.`
        : `Your exit-exam request for ${courseCode} was rejected. Your advisor will place the course in a term instead.`,
      responseNote,
    ),
  }),

  // Req 118: emailed after the second probation semester in a row
  probationWarning: ({ previous, current }) => ({
    subject: 'Diwan warning: two consecutive semesters on academic probation',
    message: `You have been on academic probation for two consecutive semesters: ${formatSemester(previous)} and ${formatSemester(current)}. If you do not leave probation in the following semester, you may be exposed to termination from the university. Please contact your academic advisor.`,
  }),

  // Req 119: advisors
  advisorAssigned: ({ student }) => ({
    subject: 'A Diwan advising student was assigned to you',
    message: `You were assigned ${formatStudent(student)} as an advising student.`,
  }),
  slotChangeSubmitted: ({ student, courseCode }) => ({
    subject: 'A Diwan slot-change request needs your review',
    message: `${formatStudent(student)} requested a slot change for ${courseCode}.`,
  }),
  slotChangeWithdrawn: ({ student, courseCode }) => ({
    subject: 'A Diwan slot-change request was withdrawn',
    message: `${formatStudent(student)} withdrew their slot-change request for ${courseCode}.`,
  }),

  // Req 120: coordinators
  graduationPlanSubmitted: ({ student, advisor }) => ({
    subject: 'A Diwan graduation plan needs your decision',
    message: `${advisor.fullName} submitted a graduation plan for ${formatStudent(student)}.`,
  }),
  exitExamRequested: ({ student, advisor, courseCode }) => ({
    subject: 'A Diwan exit-exam request needs your decision',
    message: `${advisor.fullName} requested an exit exam in ${courseCode} for ${formatStudent(student)}.`,
  }),
  mandatoryRemovalRequested: ({ student, advisor, courseCode }) => ({
    subject: 'A Diwan mandatory-course removal needs your decision',
    message: `${advisor.fullName} requested removing ${courseCode} from the mandatory courses of ${formatStudent(student)}.`,
  }),
  extraHoursRequested: ({ student, advisor, hours }) => ({
    subject: 'A Diwan extra-hours request needs your decision',
    message: `${advisor.fullName} requested ${formatHours(hours)} of extra hours for ${formatStudent(student)}.`,
  }),
  // Req 121: reminders before the advising deadline
  advisingDeadlineForAdvisor: ({ term, days, deadline, students }) => ({
    subject: `Diwan reminder: the advising deadline is ${days === 1 ? 'tomorrow' : `in ${days} days`}`,
    message: `${deadlineIn({ term, days, deadline })} ${students.length === 1 ? '1 of your assigned students still has an open schedule' : `${students.length} of your assigned students still have open schedules`}: ${listStudents(students)}.`,
  }),
  advisingDeadlineForCoordinator: ({ term, days, deadline, openCount, unassignedCount }) => ({
    subject: `Diwan reminder: the advising deadline is ${days === 1 ? 'tomorrow' : `in ${days} days`}`,
    message: `${deadlineIn({ term, days, deadline })} ${plural(openCount, 'advising schedule is', 'advising schedules are')} still open${unassignedCount > 0 ? `, and ${plural(unassignedCount, 'advising student has', 'advising students have')} no advisor` : ''}.`,
  }),

  financialReversalRequested: ({ student, kind, amount }) => ({
    subject: 'A Diwan financial reversal needs your action',
    message: kind === 'refund'
      ? `A refund of ${formatEgp(amount)} for ${formatStudent(student)} needs your action.`
      : `Cancelling the deferred charge of ${formatEgp(amount)} for ${formatStudent(student)} needs your action.`,
  }),
});

// Every email: a greeting, the message, and where to open it in Diwan
export const emailText = ({ fullName, message, url }) =>
  `Hello ${fullName},\n\n${message}\n\n${url ? `Open it in Diwan: ${url}` : 'Log in to Diwan to see the details.'}`;
