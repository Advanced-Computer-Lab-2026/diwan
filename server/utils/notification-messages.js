import { groupName } from './template-rules.js';

// The wording of every notification (reqs 117-121). Each one returns one plain sentence or two for
// the in-app message. Important ones also return the email `subject` and are emailed (AGENTS.md
// section 6); the others have no subject and stay in-app only. Subjects get the "Diwan: " prefix
// in utils/notification-emails.js.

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
  // In-app only: a confirmation of the student's own request
  swapRequestOpened: () => ({
    message: 'Your whole-schedule swap request is open. You will be notified when another student completes it.',
  }),
  // In-app only: for the student's information
  swapIntoYourGroupOpened: () => ({
    message: 'A whole-schedule swap into your group is open. You can review and complete it from Schedule swaps.',
  }),
  swapCompleted: ({ newGroup }) => ({
    subject: 'Your schedule swap is complete',
    message: `Your whole-schedule swap is complete. You are now in ${formatGroup(newGroup)}, and your weekly schedule has been updated.`,
  }),
  swapExpired: () => ({
    subject: 'Your swap request expired',
    message: 'Your whole-schedule swap request expired because the swap deadline passed. Your schedule was not changed.',
  }),
  studyGroupAssigned: ({ group, fromGroup }) => ({
    subject: 'Your group',
    message: fromGroup
      ? `You were moved from ${fromGroup} to ${formatGroup(group)}. Your new weekly schedule is ready.`
      : `You were assigned to ${formatGroup(group)}. Your weekly schedule is ready.`,
  }),

  // Req 117: advising students
  scheduleReadyForReview: () => ({
    subject: 'Your schedule is ready for review',
    message: 'Your advising schedule is ready for your review. You can request a change to one slot before it is processed.',
  }),
  slotChangeDecided: ({ decision, courseCode, replacement, responseNote }) => ({
    subject: `Your slot-change request was ${decision.toLowerCase()}`,
    message: withNote(
      decision === 'Approved'
        ? `Your slot-change request for ${courseCode} was approved.${replacement ? ` Your schedule now uses ${replacement}.` : ''}`
        : `Your slot-change request for ${courseCode} was rejected. Your schedule was not changed.`,
      responseNote,
    ),
  }),
  // In-app only: a confirmation of the student's own action
  slotChangeWithdrawnByStudent: ({ courseCode }) => ({
    message: `Your slot-change request for ${courseCode} was withdrawn. Your schedule was not changed.`,
  }),
  scheduleProcessed: () => ({
    subject: 'Your schedule was processed',
    message: 'Your advising schedule was processed and is now final. You can view and download it.',
  }),
  scheduleReopened: ({ reason }) => ({
    subject: 'Your schedule was reopened',
    message: `Your advising schedule was reopened for changes. Reason: ${reason}. You will be notified when it is ready for review again.`,
  }),
  extraHoursDecided: ({ decision, hours, total, responseNote }) => ({
    subject: `Your extra-hours request was ${decision.toLowerCase()}`,
    message: withNote(
      decision === 'Approved'
        ? `Your extra-hours request for ${formatHours(hours)} was approved. Choose to pay ${formatEgp(total)} now or add it to your next installment.`
        : `Your extra-hours request for ${formatHours(hours)} was rejected.`,
      responseNote,
    ),
  }),
  paymentSucceeded: ({ amount, method }) => ({
    subject: 'Your payment was successful',
    message: `Your payment of ${formatEgp(amount)} by ${method} was successful. Your approved extra hours and courses are now active.`,
  }),
  // In-app only: the student's own action, and no money moved
  paymentFailed: ({ amount }) => ({
    message: `Your payment of ${formatEgp(amount)} did not go through. You were not charged, and you can try again.`,
  }),
  deferredChargeConfirmed: ({ amount, installment }) => ({
    subject: 'Your charge was added to your next installment',
    message: `${formatEgp(amount)} will be added to ${installment}. Your approved extra hours and courses are now active.`,
  }),
  deferredChargeCancelled: ({ amount }) => ({
    subject: 'Your deferred charge was cancelled',
    message: `The deferred charge of ${formatEgp(amount)} was removed from your next installment. The related extra hours were removed from your schedule.`,
  }),
  // reason is set when the gateway took the money but the hours could not be activated with it
  refundIssued: ({ amount, reason }) => ({
    subject: 'Your refund was issued',
    message: {
      settled: `${formatEgp(amount)} was refunded to your wallet because your extra-hours request was already settled another way.`,
      notActivated: `${formatEgp(amount)} was refunded to your wallet because your advising schedule could not take the courses. Choose how to settle your extra-hours request again.`,
    }[reason] ?? `${formatEgp(amount)} was refunded to your wallet. The related extra hours were removed from your schedule.`,
  }),
  graduationPlanAccepted: () => ({
    subject: 'Your graduation plan was accepted',
    message: 'Your graduation plan was accepted. You can now view it.',
  }),
  // Req 106: a returned plan is a private draft again, so the student hears only that it is being changed
  graduationPlanReturned: () => ({
    subject: 'Your graduation plan is being revised',
    message: 'Your graduation plan was returned to your advisor for changes. You will be notified when it is accepted.',
  }),
  exitExamDecided: ({ decision, courseCode, responseNote }) => ({
    subject: `Your exit-exam request was ${decision.toLowerCase()}`,
    message: withNote(
      decision === 'Approved'
        ? `Your exit-exam request for ${courseCode} was approved. The course can be covered by an exit exam in your graduation plan.`
        : `Your exit-exam request for ${courseCode} was rejected. Your advisor will place the course in a term instead.`,
      responseNote,
    ),
  }),

  // Req 118: emailed after the second probation semester in a row
  probationWarning: ({ previous, current }) => ({
    subject: 'Warning: two consecutive semesters on academic probation',
    message: `You have been on academic probation for two consecutive semesters: ${formatSemester(previous)} and ${formatSemester(current)}. If you do not leave probation in the following semester, you may be exposed to termination from the university. Please contact your academic advisor.`,
  }),

  // Req 119: advisors
  advisorAssigned: ({ student }) => ({
    subject: 'An advising student was assigned to you',
    message: `You were assigned ${formatStudent(student)} as an advising student.`,
  }),
  slotChangeSubmitted: ({ student, courseCode }) => ({
    subject: 'A slot-change request needs your review',
    message: `${formatStudent(student)} requested a slot change for ${courseCode}.`,
  }),
  // In-app only: for the advisor's information (AGENTS.md section 6)
  studentPaidForAdvisor: ({ student, amount, method }) => ({
    message: `${formatStudent(student)} paid ${formatEgp(amount)} for extra hours by ${method}. The hours are now active.`,
  }),
  studentDeferredForAdvisor: ({ student, amount, installment }) => ({
    message: `${formatStudent(student)} added ${formatEgp(amount)} for extra hours to ${installment}. The hours are now active.`,
  }),
  slotChangeWithdrawn: ({ student, courseCode }) => ({
    message: `${formatStudent(student)} withdrew their slot-change request for ${courseCode}.`,
  }),

  graduationPlanDecided: ({ student, decision, responseNote }) => ({
    subject: decision === 'Accepted' ? 'A graduation plan you submitted was accepted' : 'A graduation plan you submitted was returned',
    message: withNote(
      decision === 'Accepted'
        ? `The graduation plan for ${formatStudent(student)} was accepted.`
        : `The graduation plan for ${formatStudent(student)} was returned to you for changes. It is a draft again.`,
      responseNote,
    ),
  }),

  // Req 120: coordinators
  graduationPlanSubmitted: ({ student, advisor }) => ({
    subject: 'A graduation plan needs your decision',
    message: `${advisor.fullName} submitted a graduation plan for ${formatStudent(student)}.`,
  }),
  exitExamRequested: ({ student, advisor, courseCode }) => ({
    subject: 'An exit-exam request needs your decision',
    message: `${advisor.fullName} requested an exit exam in ${courseCode} for ${formatStudent(student)}.`,
  }),
  mandatoryRemovalRequested: ({ student, advisor, courseCode }) => ({
    subject: 'A mandatory-course removal needs your decision',
    message: `${advisor.fullName} requested removing ${courseCode} from the mandatory courses of ${formatStudent(student)}.`,
  }),
  extraHoursRequested: ({ student, advisor, hours }) => ({
    subject: 'An extra-hours request needs your decision',
    message: `${advisor.fullName} requested ${formatHours(hours)} of extra hours for ${formatStudent(student)}.`,
  }),
  // Req 121: reminders before the advising deadline
  advisingDeadlineForAdvisor: ({ term, days, deadline, students }) => ({
    subject: `Reminder: the advising deadline is ${days === 1 ? 'tomorrow' : `in ${days} days`}`,
    message: `${deadlineIn({ term, days, deadline })} ${students.length === 1 ? '1 of your assigned students still has an open schedule' : `${students.length} of your assigned students still have open schedules`}: ${listStudents(students)}.`,
  }),
  advisingDeadlineForCoordinator: ({ term, days, deadline, openCount, unassignedCount }) => ({
    subject: `Reminder: the advising deadline is ${days === 1 ? 'tomorrow' : `in ${days} days`}`,
    message: `${deadlineIn({ term, days, deadline })} ${plural(openCount, 'advising schedule is', 'advising schedules are')} still open${unassignedCount > 0 ? `, and ${plural(unassignedCount, 'advising student has', 'advising students have')} no advisor` : ''}.`,
  }),

  financialReversalRequested: ({ student, kind, amount }) => ({
    subject: 'A financial reversal needs your action',
    message: kind === 'refund'
      ? `A refund of ${formatEgp(amount)} for ${formatStudent(student)} needs your action.`
      : `Cancelling the deferred charge of ${formatEgp(amount)} for ${formatStudent(student)} needs your action.`,
  }),
});
