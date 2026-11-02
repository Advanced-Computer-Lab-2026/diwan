import test from 'node:test';
import assert from 'node:assert/strict';
import { emailText, formatEgp, formatGroup, formatHours, MESSAGES } from './notification-messages.js';

const student = { fullName: 'Sara Ali', studentId: '64-12345' };
const advisor = { fullName: 'Rania Fouad' };

test('formats money, hours and study groups', () => {
  assert.equal(formatEgp(4800), 'EGP 4,800.00');
  assert.equal(formatEgp(1000.5), 'EGP 1,000.50');
  assert.equal(formatHours(1), '1 credit hour');
  assert.equal(formatHours(6), '6 credit hours');
  assert.equal(formatGroup({ major: 'CS', semester: 5, studyGroup: 3 }), 'CS semester 5, study group 3');
});

test('every message has a subject naming Diwan and a non-empty sentence', () => {
  const samples = {
    swapRequestOpened: {}, swapIntoYourGroupOpened: {}, swapCompleted: { newGroup: { major: 'CS', semester: 5, studyGroup: 2 } },
    studyGroupAssigned: { group: { major: 'CS', semester: 5, studyGroup: 2 } }, scheduleReadyForReview: {},
    slotChangeDecided: { decision: 'Approved', courseCode: 'CSEN 501' }, scheduleProcessed: {}, scheduleReopened: { reason: 'Clash' },
    extraHoursDecided: { decision: 'Rejected', hours: 3, total: 2400 }, paymentSucceeded: { amount: 800, method: 'wallet' },
    paymentFailed: { amount: 800 }, deferredChargeConfirmed: { amount: 800, installment: 'the Spring installment' },
    deferredChargeCancelled: { amount: 800 }, refundIssued: { amount: 800 }, graduationPlanAccepted: {},
    exitExamDecided: { decision: 'Approved', courseCode: 'MATH 401' }, advisorAssigned: { student },
    slotChangeSubmitted: { student, courseCode: 'CSEN 501' }, slotChangeWithdrawn: { student, courseCode: 'CSEN 501' },
    graduationPlanSubmitted: { student, advisor }, exitExamRequested: { student, advisor, courseCode: 'MATH 401' },
    mandatoryRemovalRequested: { student, advisor, courseCode: 'PHYS 101' }, extraHoursRequested: { student, advisor, hours: 3 },
    financialReversalRequested: { student, kind: 'refund', amount: 800 },
  };
  assert.deepEqual(Object.keys(samples).sort(), Object.keys(MESSAGES).sort());
  for (const [name, input] of Object.entries(samples)) {
    const { subject, message } = MESSAGES[name](input);
    assert.match(subject, /Diwan/, name);
    assert.ok(message.length > 20 && !message.includes('undefined'), name);
  }
});

test('a swap opened into your group never names the requester', () => {
  const { message } = MESSAGES.swapIntoYourGroupOpened();
  assert.equal(message, 'A whole-schedule swap into your study group is open. You can review and complete it from Schedule swaps.');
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
  assert.equal(MESSAGES.slotChangeDecided({ decision: 'Rejected', courseCode: 'CSEN 501' }).subject, 'Your Diwan slot-change request was rejected');
  assert.equal(
    MESSAGES.extraHoursDecided({ decision: 'Approved', hours: 6, total: 4800 }).message,
    'Your extra-hours request for 6 credit hours was approved. Choose to pay EGP 4,800.00 now or add it to your next installment.',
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

test('the study-group message keeps the existing wording', () => {
  const group = { major: 'CS', semester: 5, studyGroup: 3 };
  assert.equal(MESSAGES.studyGroupAssigned({ group }).message, 'You were assigned to CS semester 5, study group 3. Your weekly schedule is ready.');
  assert.equal(
    MESSAGES.studyGroupAssigned({ group, fromGroup: 1 }).message,
    'You were moved from study group 1 to CS semester 5, study group 3. Your new weekly schedule is ready.',
  );
});

test('emails greet the person and say where to open the notification', () => {
  assert.equal(
    emailText({ fullName: 'Sara Ali', message: 'Your schedule was processed.', url: 'http://127.0.0.1:5173/schedule' }),
    'Hello Sara Ali,\n\nYour schedule was processed.\n\nOpen it in Diwan: http://127.0.0.1:5173/schedule',
  );
  assert.equal(emailText({ fullName: 'Sara Ali', message: 'Done.', url: null }), 'Hello Sara Ali,\n\nDone.\n\nLog in to Diwan to see the details.');
});
