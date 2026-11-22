import test from 'node:test';
import assert from 'node:assert/strict';
import { formatEgp, formatGroup, formatHours, MESSAGES } from './notification-messages.js';

const student = { fullName: 'Sara Ali', studentId: '64-12345' };
const advisor = { fullName: 'Rania Fouad' };
const term = { season: 'Winter', academicYear: '2026/2027' };
// Cairo midnight of 10 Nov 2026
const deadline = new Date('2026-11-09T22:00:00.000Z');

test('formats money, hours and study groups', () => {
  assert.equal(formatEgp(4800), 'EGP 4,800.00');
  assert.equal(formatEgp(1000.5), 'EGP 1,000.50');
  assert.equal(formatHours(1), '1 credit hour');
  assert.equal(formatHours(6), '6 credit hours');
  assert.equal(formatGroup({ major: 'CS', semester: 5, lectureGroup: 1, tutorialGroup: 3 }), 'CS semester 5, Group 1 · Tutorial 3');
});

// AGENTS.md section 6: confirmations of the user's own action and for-your-information updates are in-app only
const IN_APP_ONLY = [
  'swapRequestOpened', 'swapIntoYourGroupOpened', 'paymentFailed', 'slotChangeWithdrawn', 'slotChangeWithdrawnByStudent',
  'studentPaidForAdvisor', 'studentDeferredForAdvisor',
];

test('important messages have an email subject, in-app-only ones have none, and every message is a sentence', () => {
  const samples = {
    swapRequestOpened: {}, swapIntoYourGroupOpened: {}, swapCompleted: { newGroup: { major: 'CS', semester: 5, lectureGroup: 1, tutorialGroup: 2 } },
    studyGroupAssigned: { group: { major: 'CS', semester: 5, lectureGroup: 1, tutorialGroup: 2 } }, scheduleReadyForReview: {},
    slotChangeDecided: { decision: 'Approved', courseCode: 'CSEN 501' }, scheduleProcessed: {}, scheduleReopened: { reason: 'Clash' },
    extraHoursDecided: { decision: 'Rejected', hours: 3, total: 2400 }, paymentSucceeded: { amount: 800, method: 'wallet' },
    paymentFailed: { amount: 800 }, deferredChargeConfirmed: { amount: 800, installment: 'the Spring installment' },
    deferredChargeCancelled: { amount: 800 }, refundIssued: { amount: 800 }, graduationPlanAccepted: {},
    exitExamDecided: { decision: 'Approved', courseCode: 'MATH 401' }, advisorAssigned: { student },
    slotChangeSubmitted: { student, courseCode: 'CSEN 501' }, slotChangeWithdrawn: { student, courseCode: 'CSEN 501' },
    graduationPlanSubmitted: { student, advisor }, exitExamRequested: { student, advisor, courseCode: 'MATH 401' },
    mandatoryRemovalRequested: { student, advisor, courseCode: 'PHYS 101' }, extraHoursRequested: { student, advisor, hours: 3 },
    financialReversalRequested: { student, kind: 'refund', amount: 800 },
    swapExpired: {}, slotChangeWithdrawnByStudent: { courseCode: 'CSEN 501' }, graduationPlanReturned: {},
    graduationPlanDecided: { student, decision: 'Rejected', responseNote: 'Move CSEN 601.' },
    studentPaidForAdvisor: { student, amount: 800, method: 'wallet' },
    studentDeferredForAdvisor: { student, amount: 800, installment: 'the Spring installment' },
    probationWarning: { previous: { season: 'Winter', academicYear: '2025/2026', gpa: 3.8 }, current: { season: 'Spring', academicYear: '2025/2026', gpa: 3.9 } },
    advisingDeadlineForAdvisor: { term, days: 3, deadline, students: [student] },
    advisingDeadlineForCoordinator: { term, days: 3, deadline, openCount: 4, unassignedCount: 1 },
  };
  assert.deepEqual(Object.keys(samples).sort(), Object.keys(MESSAGES).sort());
  for (const [name, input] of Object.entries(samples)) {
    const { subject, message } = MESSAGES[name](input);
    if (IN_APP_ONLY.includes(name)) assert.equal(subject, undefined, name);
    else assert.ok(subject.length > 5 && !subject.includes('Diwan'), name);
    assert.ok(message.length > 20 && !message.includes('undefined'), name);
  }
});

test('a swap opened into your group never names the requester', () => {
  const { message } = MESSAGES.swapIntoYourGroupOpened();
  assert.equal(message, 'A whole-schedule swap into your group is open. You can review and complete it from Schedule swaps.');
});

test('decisions say what happened and include the response note when there is one', () => {
  assert.equal(
    MESSAGES.slotChangeDecided({ decision: 'Approved', courseCode: 'CSEN 501', replacement: 'Tutorial group 4' }).message,
    'Your slot-change request for CSEN 501 was approved. Your schedule now uses Tutorial group 4.',
  );
  assert.equal(
    MESSAGES.slotChangeDecided({ decision: 'Rejected', courseCode: 'CSEN 501', responseNote: 'No seats left.' }).message,
    'Your slot-change request for CSEN 501 was rejected. Your schedule was not changed. Note: No seats left.',
  );
  assert.equal(MESSAGES.slotChangeDecided({ decision: 'Rejected', courseCode: 'CSEN 501' }).subject, 'Your slot-change request was rejected');
  assert.equal(
    MESSAGES.extraHoursDecided({ decision: 'Approved', hours: 6, total: 4800 }).message,
    'Your extra-hours request for 6 credit hours was approved. Choose to pay EGP 4,800.00 now or add it to your next installment.',
  );
});

test('a refund says why the money went back to the wallet', () => {
  assert.equal(
    MESSAGES.refundIssued({ amount: 800 }).message,
    'EGP 800.00 was refunded to your wallet. The related extra hours were removed from your schedule.',
  );
  assert.equal(
    MESSAGES.refundIssued({ amount: 800, reason: 'settled' }).message,
    'EGP 800.00 was refunded to your wallet because your extra-hours request was already settled another way.',
  );
  assert.match(MESSAGES.refundIssued({ amount: 800, reason: 'notActivated' }).message, /could not take the courses\. Choose how to settle/);
  assert.equal(
    MESSAGES.refundIssued({ amount: 800, reason: 'unknown' }).message,
    'EGP 800.00 was refunded to your wallet. The related extra hours were removed from your schedule.',
  );
});

test('notes are omitted when empty and singular hours are worded correctly', () => {
  assert.equal(
    MESSAGES.slotChangeDecided({ decision: 'Approved', courseCode: 'CSEN 501' }).message,
    'Your slot-change request for CSEN 501 was approved.',
  );
  assert.equal(
    MESSAGES.extraHoursDecided({ decision: 'Rejected', hours: 1, total: 800, responseNote: '' }).message,
    'Your extra-hours request for 1 credit hour was rejected.',
  );
  assert.equal(
    MESSAGES.graduationPlanDecided({ student, decision: 'Accepted', responseNote: '' }).message,
    'The graduation plan for Sara Ali (64-12345) was accepted.',
  );
});

test('staff messages name the student with their ID', () => {
  assert.equal(MESSAGES.slotChangeSubmitted({ student, courseCode: 'CSEN 501' }).message, 'Sara Ali (64-12345) requested a slot change for CSEN 501.');
  assert.equal(MESSAGES.advisorAssigned({ student }).message, 'You were assigned Sara Ali (64-12345) as an advising student.');
  assert.equal(
    MESSAGES.extraHoursRequested({ student, advisor, hours: 3 }).message,
    'Rania Fouad requested 3 credit hours of extra hours for Sara Ali (64-12345).',
  );
  assert.match(MESSAGES.financialReversalRequested({ student, kind: 'cancellation', amount: 800 }).message, /^Cancelling the deferred charge of EGP 800\.00/);
});

test('deadline reminders name the term, the days left and the open schedules', () => {
  const students = Array.from({ length: 7 }, (_, i) => ({ fullName: `Student ${i + 1}`, studentId: `64-1000${i + 1}` }));
  assert.equal(
    MESSAGES.advisingDeadlineForAdvisor({ term, days: 3, deadline, students: students.slice(0, 2) }).message,
    'The advising deadline for Winter 2026/2027 is in 3 days (10 Nov 2026). 2 of your assigned students still have open schedules: Student 1 (64-10001), Student 2 (64-10002).',
  );
  const one = MESSAGES.advisingDeadlineForAdvisor({ term, days: 1, deadline, students: students.slice(0, 1) });
  assert.equal(one.subject, 'Reminder: the advising deadline is tomorrow');
  assert.equal(one.message, 'The advising deadline for Winter 2026/2027 is tomorrow (10 Nov 2026). 1 of your assigned students still has an open schedule: Student 1 (64-10001).');
  assert.match(MESSAGES.advisingDeadlineForAdvisor({ term, days: 7, deadline, students }).message, /Student 5 \(64-10005\), and 2 more\.$/);
  assert.equal(
    MESSAGES.advisingDeadlineForCoordinator({ term, days: 7, deadline, openCount: 12, unassignedCount: 2 }).message,
    'The advising deadline for Winter 2026/2027 is in 7 days (10 Nov 2026). 12 advising schedules are still open, and 2 advising students have no advisor.',
  );
  assert.equal(
    MESSAGES.advisingDeadlineForCoordinator({ term, days: 3, deadline, openCount: 1, unassignedCount: 0 }).message,
    'The advising deadline for Winter 2026/2027 is in 3 days (10 Nov 2026). 1 advising schedule is still open.',
  );
});

test('the probation warning names both semesters and the termination risk', () => {
  const { subject, message } = MESSAGES.probationWarning({
    previous: { season: 'Spring', academicYear: '2025/2026', gpa: 3.8 },
    current: { season: 'Summer', academicYear: '2025/2026', gpa: 3.75 },
  });
  assert.equal(subject, 'Warning: two consecutive semesters on academic probation');
  assert.equal(
    message,
    'You have been on academic probation for two consecutive semesters: Spring 2025/2026 (GPA 3.80) and Summer 2025/2026 (GPA 3.75). If you do not leave probation in the following semester, you may be exposed to termination from the university. Please contact your academic advisor.',
  );
});

test('the study-group message keeps the existing wording', () => {
  const group = { major: 'CS', semester: 5, lectureGroup: 1, tutorialGroup: 3 };
  assert.equal(MESSAGES.studyGroupAssigned({ group }).message, 'You were assigned to CS semester 5, Group 1 · Tutorial 3. Your weekly schedule is ready.');
  assert.equal(
    MESSAGES.studyGroupAssigned({ group, fromGroup: 'Group 1 · Tutorial 1' }).message,
    'You were moved from Group 1 · Tutorial 1 to CS semester 5, Group 1 · Tutorial 3. Your new weekly schedule is ready.',
  );
});

test('exit-exam decisions are addressed to the student and say what happens next', () => {
  assert.equal(
    MESSAGES.exitExamDecided({ decision: 'Approved', courseCode: 'MATH 401' }).message,
    'Your exit-exam request for MATH 401 was approved. The course can be covered by an exit exam in your graduation plan.',
  );
  assert.equal(
    MESSAGES.exitExamDecided({ decision: 'Rejected', courseCode: 'MATH 401', responseNote: 'Offered in Summer.' }).message,
    'Your exit-exam request for MATH 401 was rejected. Your advisor will place the course in a term instead. Note: Offered in Summer.',
  );
});
