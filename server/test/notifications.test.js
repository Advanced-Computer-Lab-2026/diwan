import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import nodemailer from 'nodemailer';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Notification from '../models/notification.js';
import Student from '../models/student.js';
import {
  notifyAdvisorAssigned,
  notifyAdvisorOfOpenSchedules,
  notifyCoordinatorOfOpenSchedules,
  notifyDeferredChargeCancelled,
  notifyDeferredChargeConfirmed,
  notifyExitExamDecided,
  notifyExitExamRequested,
  notifyExtraHoursDecided,
  notifyExtraHoursRequested,
  notifyFinancialReversalRequested,
  notifyGraduationPlanAccepted,
  notifyGraduationPlanDecided,
  notifyGraduationPlanSubmitted,
  notifyMandatoryRemovalRequested,
  notifyPaymentFailed,
  notifyPaymentSucceeded,
  notifyProbationWarning,
  notifyRefundIssued,
  notifyScheduleProcessed,
  notifyScheduleReadyForReview,
  notifyScheduleReopened,
  notifySlotChangeDecided,
  notifySlotChangeSubmitted,
  notifySlotChangeWithdrawn,
  notifyStudyGroupAssigned,
  notifySwapCompleted,
  notifySwapExpired,
  notifySwapRequestOpened,
  schedulePage,
} from '../utils/notifications.js';

// Reqs 117, 119 and 120: who receives each notification in-app, and which ones are also emailed (AGENTS.md section 6)
test('notification delivery', async (t) => {
  process.env.NODE_ENV = 'test';
  delete process.env.SMTP_HOST;
  process.env.CLIENT_URL = 'http://diwan.test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('notification_delivery_test'));

  // Without SMTP_HOST, sendEmail prints the email; collect those instead of printing them
  const emails = [];
  t.mock.method(console, 'log', (text) => emails.push(text));
  const errors = [];
  t.mock.method(console, 'error', (text) => errors.push(text));
  // Emails are sent after the notification is saved, without being awaited; wait for them
  const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
  const reset = async () => { emails.length = 0; errors.length = 0; await Notification.deleteMany({}); };
  const inbox = async (user) => (await Notification.find({ userId: user._id }).sort({ _id: 1 }).lean())
    .map(({ message, link }) => ({ message, link }));

  const passwordHash = 'not-used';
  const advisor = await Advisor.create({ fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const removedAdvisor = await Advisor.create({ fullName: 'Old Advisor', email: 'old.advisor@guc.edu.eg', passwordHash, inAdvisingSystem: false });
  const [coordinator, secondCoordinator, inactiveCoordinator] = await Coordinator.create([
    { fullName: 'Coordinator One', email: 'coordinator.one@guc.edu.eg', passwordHash },
    { fullName: 'Coordinator Two', email: 'coordinator.two@guc.edu.eg', passwordHash },
    { fullName: 'Coordinator Off', email: 'coordinator.off@guc.edu.eg', passwordHash, isActive: false },
  ]);
  const makeStudent = (n, extra) => ({
    fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`, passwordHash, studentId: `64-${10000 + n}`,
    studentType: 'Normal', major: 'CS', currentSemester: 5, ...extra,
  });
  const [requester, eligible, otherEligible, advising, unadvised, inactive, removedAdvisorsStudent] = await Student.create([
    makeStudent(1), makeStudent(2), makeStudent(3),
    makeStudent(4, { studentType: 'Advising', fullName: 'Sara Ali', advisorId: advisor._id }),
    makeStudent(5, { studentType: 'Advising' }),
    makeStudent(6, { studentType: 'Advising', isActive: false, advisorId: advisor._id }),
    makeStudent(7, { studentType: 'Advising', advisorId: removedAdvisor._id }),
  ]);

  await t.test('sends one in-app notification and one email with the same message and link', async () => {
    await reset();
    assert.equal(await notifyScheduleReopened({ student: advising, reason: 'A course clash' }), 1);
    await settle();
    const [notification] = await inbox(advising);
    assert.equal(notification.link, '/schedule');
    assert.match(notification.message, /^Your advising schedule was reopened for changes\. Reason: A course clash\./);
    assert.equal(emails.length, 1);
    assert.match(emails[0], /To: student4@student\.guc\.edu\.eg/);
    assert.match(emails[0], /Subject: Diwan: Your schedule was reopened/);
    assert.match(emails[0], /Hello Sara Ali,/);
    assert.ok(emails[0].includes(notification.message));
    assert.match(emails[0], /Open it in Diwan: http:\/\/diwan\.test\/schedule/);
  });

  await t.test('a link can be overridden or turned off', async () => {
    await reset();
    await notifySlotChangeDecided({ student: advising, decision: 'Approved', courseCode: 'CSEN 501', link: '/slot-change-requests/abc' });
    await notifyGraduationPlanAccepted({ student: advising, link: null });
    await settle();
    const links = (await inbox(advising)).map((n) => n.link).sort();
    assert.deepEqual(links, ['/slot-change-requests/abc', null].sort());
    assert.match(emails[1], /Log in to Diwan to see the details\./);
  });

  await t.test('deactivated accounts receive nothing', async () => {
    await reset();
    assert.equal(await notifyPaymentSucceeded({ student: inactive, amount: 800, method: 'wallet' }), 0);
    await settle();
    assert.equal(await Notification.countDocuments(), 0);
    assert.equal(emails.length, 0);
  });

  await t.test('students only receive events for their own student type', async () => {
    await reset();
    assert.equal(await notifyPaymentSucceeded({ student: requester, amount: 800, method: 'wallet' }), 0);
    assert.equal(await notifyStudyGroupAssigned({ student: advising, group: { major: 'CS', semester: 5, lectureGroup: 1, tutorialGroup: 1 } }), 0);
    assert.equal(await Notification.countDocuments(), 0);
    assert.equal(emails.length, 0);
    assert.equal(errors.length, 2);
  });

  await t.test('an opened swap notifies the requester and the eligible students, never revealing the requester', async () => {
    await reset();
    const sent = await notifySwapRequestOpened({ requester, eligibleStudents: [eligible, otherEligible, requester, advising] });
    assert.equal(sent, 3);
    assert.match((await inbox(requester))[0].message, /^Your whole-schedule swap request is open/);
    for (const student of [eligible, otherEligible]) {
      const [notification] = await inbox(student);
      assert.equal(notification.link, '/swaps');
      assert.ok(!notification.message.includes(requester.fullName) && !notification.message.includes(requester.studentId));
    }
    assert.equal((await inbox(advising)).length, 0);
    await settle();
    assert.equal(emails.length, 0, 'opening a swap is in-app only');
  });

  await t.test('a completed swap tells each student their own new group', async () => {
    await reset();
    await notifySwapCompleted({
      requester, requesterNewGroup: { major: 'CS', semester: 5, lectureGroup: 1, tutorialGroup: 2 },
      completer: eligible, completerNewGroup: { major: 'CS', semester: 5, lectureGroup: 1, tutorialGroup: 1 },
    });
    assert.match((await inbox(requester))[0].message, /You are now in CS semester 5, Group 1 · Tutorial 2,/);
    assert.match((await inbox(eligible))[0].message, /You are now in CS semester 5, Group 1 · Tutorial 1,/);
    assert.ok(!(await inbox(eligible))[0].message.includes(requester.fullName));
  });

  await t.test('slot-change submissions and withdrawals go to the assigned advisor only', async () => {
    await reset();
    assert.equal(await notifySlotChangeSubmitted({ student: advising, courseCode: 'CSEN 501' }), 1);
    assert.equal(await notifySlotChangeWithdrawn({ student: advising, courseCode: 'CSEN 501' }), 2);
    assert.deepEqual(await inbox(advising), [{
      message: 'Your slot-change request for CSEN 501 was withdrawn. Your schedule was not changed.',
      link: '/slot-change-requests',
    }]);
    assert.deepEqual(await inbox(advisor), [
      { message: 'Sara Ali (64-10004) requested a slot change for CSEN 501.', link: '/students/64-10004' },
      { message: 'Sara Ali (64-10004) withdrew their slot-change request for CSEN 501.', link: '/students/64-10004' },
    ]);
    assert.equal(await notifySlotChangeSubmitted({ student: unadvised, courseCode: 'CSEN 501' }), 0);
    assert.equal(await notifySlotChangeSubmitted({ student: removedAdvisorsStudent, courseCode: 'CSEN 501' }), 0);
    assert.equal((await inbox(removedAdvisor)).length, 0);
    await settle();
    assert.equal(emails.length, 1, 'only the submission needs a decision, so only it is emailed');
    assert.match(emails[0], /Subject: Diwan: A slot-change request needs your review/);
  });

  await t.test('assigning an advising student notifies the advisor', async () => {
    await reset();
    assert.equal(await notifyAdvisorAssigned({ advisor, student: advising }), 1);
    assert.deepEqual(await inbox(advisor), [{ message: 'You were assigned Sara Ali (64-10004) as an advising student.', link: '/students/64-10004' }]);
  });

  await t.test('requests that need action notify every active coordinator', async () => {
    await reset();
    assert.equal(await notifyExtraHoursRequested({ student: advising, advisor, hours: 3 }), 2);
    assert.equal(await notifyFinancialReversalRequested({ student: advising, kind: 'refund', amount: 800 }), 2);
    for (const user of [coordinator, secondCoordinator]) {
      assert.deepEqual((await inbox(user)).map((n) => n.message), [
        'Rania Fouad requested 3 credit hours of extra hours for Sara Ali (64-10004).',
        'A refund of EGP 800.00 for Sara Ali (64-10004) needs your action.',
      ]);
    }
    assert.equal((await inbox(inactiveCoordinator)).length, 0);
  });

  await t.test('a payment also tells the assigned advisor, in-app only', async () => {
    await reset();
    assert.equal(await notifyPaymentSucceeded({ student: advising, amount: 800, method: 'wallet' }), 2);
    await settle();
    assert.deepEqual((await inbox(advisor)).map((n) => n.message), ['Sara Ali (64-10004) paid EGP 800.00 for extra hours by wallet. The hours are now active.']);
    assert.equal(emails.length, 1);
    assert.match(emails[0], /To: student4@student\.guc\.edu\.eg/);
  });

  await t.test('a graduation-plan decision tells the student and the submitting advisor', async () => {
    await reset();
    assert.equal(await notifyGraduationPlanDecided({ student: advising, advisor, decision: 'Rejected', responseNote: 'Move CSEN 601.', planId: 'p1' }), 2);
    await settle();
    assert.deepEqual(await inbox(advising), [{
      message: 'Your graduation plan was returned to your advisor for changes. You will be notified when it is accepted.', link: null,
    }]);
    assert.deepEqual(await inbox(advisor), [{
      message: 'The graduation plan for Sara Ali (64-10004) was returned to you for changes. It is a draft again. Note: Move CSEN 601.',
      link: '/graduation-plans/p1',
    }]);
    assert.equal(emails.length, 2);
  });

  await t.test('a failed email is logged and never fails the action', async () => {
    await reset();
    process.env.SMTP_HOST = 'smtp.test';
    t.mock.method(nodemailer, 'createTransport', () => ({ sendMail: async () => { throw new Error('SMTP is down'); } }));
    assert.equal(await notifyScheduleReopened({ student: advising, reason: 'Clash' }), 1);
    await settle();
    delete process.env.SMTP_HOST;
    assert.equal((await inbox(advising)).length, 1);
    assert.match(errors[0], new RegExp(`Notification email to user ${advising._id} failed: SMTP is down`));
  });

  await t.test('schedulePage encodes a term id and falls back without one', () => {
    assert.equal(schedulePage(null), '/schedule');
    assert.equal(schedulePage(undefined), '/schedule');
    assert.equal(schedulePage('abc 1'), '/schedule?termId=abc%201');
  });

  await t.test('an expired swap tells only the normal requester and is emailed', async () => {
    await reset();
    assert.equal(await notifySwapExpired({ student: requester }), 1);
    assert.equal(await notifySwapExpired({ student: advising }), 0);
    await settle();
    assert.deepEqual(await inbox(requester), [{
      message: 'Your whole-schedule swap request expired because the swap deadline passed. Your schedule was not changed.',
      link: '/swaps',
    }]);
    assert.equal(emails.length, 1);
    assert.match(emails[0], /Subject: Diwan: Your swap request expired/);
  });

  await t.test('study-group assignment opens the term schedule and is emailed', async () => {
    await reset();
    const termId = new mongoose.Types.ObjectId();
    assert.equal(await notifyStudyGroupAssigned({
      student: requester,
      group: { major: 'CS', semester: 5, lectureGroup: 1, tutorialGroup: 2, termId },
      fromGroup: 'Group 1 · Tutorial 1',
    }), 1);
    await settle();
    assert.deepEqual(await inbox(requester), [{
      message: 'You were moved from Group 1 · Tutorial 1 to CS semester 5, Group 1 · Tutorial 2. Your new weekly schedule is ready.',
      link: `/schedule?termId=${termId}`,
    }]);
    assert.equal(emails.length, 1);
  });

  await t.test('schedule ready, processed and reopened open the term page and are emailed', async () => {
    await reset();
    const termId = new mongoose.Types.ObjectId();
    assert.equal(await notifyScheduleReadyForReview({ student: advising, termId }), 1);
    assert.equal(await notifyScheduleProcessed({ student: advising, termId }), 1);
    assert.equal(await notifyScheduleReopened({ student: advising, reason: 'Capacity', termId }), 1);
    await settle();
    const page = `/schedule?termId=${termId}`;
    assert.deepEqual((await inbox(advising)).map((n) => n.link), [page, page, page]);
    assert.equal(emails.length, 3);
  });

  await t.test('slot-change decisions cover approve with replacement and reject with a note', async () => {
    await reset();
    assert.equal(await notifySlotChangeDecided({
      student: advising, decision: 'Approved', courseCode: 'CSEN 501', replacement: 'Tutorial group 4',
    }), 1);
    assert.equal(await notifySlotChangeDecided({
      student: advising, decision: 'Rejected', courseCode: 'CSEN 501', responseNote: 'No seats left.',
    }), 1);
    await settle();
    assert.deepEqual((await inbox(advising)).map((n) => n.message), [
      'Your slot-change request for CSEN 501 was approved. Your schedule now uses Tutorial group 4.',
      'Your slot-change request for CSEN 501 was rejected. Your schedule was not changed. Note: No seats left.',
    ]);
    assert.equal(emails.length, 2);
  });

  await t.test('extra-hours decisions tell the student whether to pay or that they were rejected', async () => {
    await reset();
    assert.equal(await notifyExtraHoursDecided({
      student: advising, decision: 'Approved', hours: 3, total: 2400, link: '/my-extra-hours-requests/r1',
    }), 1);
    assert.equal(await notifyExtraHoursDecided({
      student: advising, decision: 'Rejected', hours: 3, total: 2400, responseNote: 'Over the limit.',
    }), 1);
    await settle();
    assert.deepEqual(await inbox(advising), [
      {
        message: 'Your extra-hours request for 3 credit hours was approved. Choose to pay EGP 2,400.00 now or add it to your next installment.',
        link: '/my-extra-hours-requests/r1',
      },
      {
        message: 'Your extra-hours request for 3 credit hours was rejected. Note: Over the limit.',
        link: '/my-extra-hours-requests',
      },
    ]);
    assert.equal(emails.length, 2);
  });

  await t.test('a failed payment is in-app only and a successful deferral also tells the advisor', async () => {
    await reset();
    assert.equal(await notifyPaymentFailed({ student: advising, amount: 1600, link: '/my-payments/p1' }), 1);
    assert.equal(await notifyDeferredChargeConfirmed({
      student: advising, amount: 1600, installment: 'the Winter installment', link: '/my-payments/d1',
    }), 2);
    await settle();
    assert.deepEqual(await inbox(advising), [
      {
        message: 'Your payment of EGP 1,600.00 did not go through. You were not charged, and you can try again.',
        link: '/my-payments/p1',
      },
      {
        message: 'EGP 1,600.00 will be added to the Winter installment. Your approved extra hours and courses are now active.',
        link: '/my-payments/d1',
      },
    ]);
    assert.deepEqual((await inbox(advisor)).map((n) => n.message), [
      'Sara Ali (64-10004) added EGP 1,600.00 for extra hours to the Winter installment. The hours are now active.',
    ]);
    assert.equal(emails.length, 1, 'only the deferral is emailed; a failed payment is in-app only');
    assert.match(emails[0], /To: student4@student\.guc\.edu\.eg/);
  });

  await t.test('cancelled charges and refunds cover every refund reason and are emailed', async () => {
    await reset();
    assert.equal(await notifyDeferredChargeCancelled({ student: advising, amount: 800, link: '/my-payments/d2' }), 1);
    assert.equal(await notifyRefundIssued({ student: advising, amount: 800, link: '/my-payments/p2' }), 1);
    assert.equal(await notifyRefundIssued({ student: advising, amount: 800, reason: 'settled', link: '/my-payments/p3' }), 1);
    assert.equal(await notifyRefundIssued({ student: advising, amount: 800, reason: 'notActivated', link: '/my-payments/p4' }), 1);
    await settle();
    assert.deepEqual((await inbox(advising)).map((n) => n.message), [
      'The deferred charge of EGP 800.00 was removed from your next installment. The related extra hours were removed from your schedule.',
      'EGP 800.00 was refunded to your wallet. The related extra hours were removed from your schedule.',
      'EGP 800.00 was refunded to your wallet because your extra-hours request was already settled another way.',
      'EGP 800.00 was refunded to your wallet because your advising schedule could not take the courses. Choose how to settle your extra-hours request again.',
    ]);
    assert.equal(emails.length, 4);
  });

  await t.test('an accepted graduation plan tells the student and the submitting advisor', async () => {
    await reset();
    assert.equal(await notifyGraduationPlanDecided({
      student: advising, advisor, decision: 'Accepted', responseNote: 'Looks good.', planId: 'plan-ok',
    }), 2);
    await settle();
    assert.deepEqual(await inbox(advising), [{
      message: 'Your graduation plan was accepted. You can now view it.',
      link: '/my-graduation-plan',
    }]);
    assert.deepEqual(await inbox(advisor), [{
      message: 'The graduation plan for Sara Ali (64-10004) was accepted. Note: Looks good.',
      link: '/graduation-plans/plan-ok',
    }]);
    assert.equal(emails.length, 2);
  });

  await t.test('exit-exam decisions tell the advising student and are emailed', async () => {
    await reset();
    assert.equal(await notifyExitExamDecided({
      student: advising, decision: 'Approved', courseCode: 'MATH 401', link: '/my-exit-exam-requests/e1',
    }), 1);
    assert.equal(await notifyExitExamDecided({
      student: advising, decision: 'Rejected', courseCode: 'MATH 401', responseNote: 'Offered in Summer.',
    }), 1);
    await settle();
    assert.deepEqual((await inbox(advising)).map((n) => n.message), [
      'Your exit-exam request for MATH 401 was approved. The course can be covered by an exit exam in your graduation plan.',
      'Your exit-exam request for MATH 401 was rejected. Your advisor will place the course in a term instead. Note: Offered in Summer.',
    ]);
    assert.equal(emails.length, 2);
  });

  await t.test('the probation warning is emailed first and only then saved in-app', async () => {
    await reset();
    const previous = { season: 'Winter', academicYear: '2025/2026', gpa: 3.8 };
    const current = { season: 'Spring', academicYear: '2025/2026', gpa: 3.9 };
    assert.equal(await notifyProbationWarning({ student: advising, previous, current }), true);
    assert.equal(await notifyProbationWarning({ student: inactive, previous, current }), false);
    assert.equal(await notifyProbationWarning({ student: requester, previous, current }), false);
    await settle();
    assert.deepEqual(await inbox(advising), [{
      message: 'You have been on academic probation for two consecutive semesters: Winter 2025/2026 (GPA 3.80) and Spring 2025/2026 (GPA 3.90). If you do not leave probation in the following semester, you may be exposed to termination from the university. Please contact your academic advisor.',
      link: '/academic-history/64-10004',
    }]);
    assert.equal(emails.length, 1);
    assert.match(emails[0], /Subject: Diwan: Warning: two consecutive semesters on academic probation/);
    assert.equal((await inbox(inactive)).length, 0);
  });

  await t.test('a failed probation-warning email is not saved in-app so it can be retried', async () => {
    await reset();
    process.env.SMTP_HOST = 'smtp.test';
    t.mock.method(nodemailer, 'createTransport', () => ({ sendMail: async () => { throw new Error('SMTP is down'); } }));
    assert.equal(await notifyProbationWarning({
      student: advising,
      previous: { season: 'Winter', academicYear: '2025/2026', gpa: 3.8 },
      current: { season: 'Spring', academicYear: '2025/2026', gpa: 3.9 },
    }), false);
    delete process.env.SMTP_HOST;
    assert.equal(await Notification.countDocuments(), 0);
    assert.match(errors[0], /SMTP is down/);
  });

  await t.test('an inactive advisor is not assigned a student notification', async () => {
    await reset();
    const inactiveAdvisor = await Advisor.create({
      fullName: 'Inactive', email: 'inactive.advisor@guc.edu.eg', passwordHash, inAdvisingSystem: true, isActive: false,
    });
    assert.equal(await notifyAdvisorAssigned({ advisor: inactiveAdvisor, student: advising }), 0);
    assert.equal(await Notification.countDocuments(), 0);
  });

  await t.test('coordinator action requests name the advisor and skip inactive coordinators', async () => {
    await reset();
    assert.equal(await notifyGraduationPlanSubmitted({
      student: advising, advisor, link: '/graduation-plans/g1',
    }), 2);
    assert.equal(await notifyExitExamRequested({
      student: advising, advisor, courseCode: 'MATH 401', link: '/exit-exam-requests/e1',
    }), 2);
    assert.equal(await notifyMandatoryRemovalRequested({
      student: advising, advisor, courseCode: 'PHYS 101', link: '/mandatory-courses',
    }), 2);
    for (const user of [coordinator, secondCoordinator]) {
      assert.deepEqual((await inbox(user)).map((n) => n.message), [
        'Rania Fouad submitted a graduation plan for Sara Ali (64-10004).',
        'Rania Fouad requested an exit exam in MATH 401 for Sara Ali (64-10004).',
        'Rania Fouad requested removing PHYS 101 from the mandatory courses of Sara Ali (64-10004).',
      ]);
    }
    assert.equal((await inbox(inactiveCoordinator)).length, 0);
    await settle();
    assert.equal(emails.length, 6);
  });

  await t.test('a coordinator request without an advisor record falls back to An advisor', async () => {
    await reset();
    assert.equal(await notifyExtraHoursRequested({ student: advising, hours: 2 }), 2);
    assert.match((await inbox(coordinator))[0].message, /^An advisor requested 2 credit hours/);
  });

  await t.test('deadline reminders skip empty lists, removed advisors and non-coordinators', async () => {
    await reset();
    const term = { season: 'Winter', academicYear: '2026/2027' };
    const deadline = new Date('2026-11-09T22:00:00.000Z');
    assert.equal(await notifyAdvisorOfOpenSchedules({
      advisor, term, days: 3, deadline, students: [],
    }), 0);
    assert.equal(await notifyAdvisorOfOpenSchedules({
      advisor: removedAdvisor, term, days: 3, deadline, students: [advising],
    }), 0);
    assert.equal(await notifyCoordinatorOfOpenSchedules({
      coordinator, term, days: 3, deadline, openCount: 0, unassignedCount: 0,
    }), 0);
    assert.equal(await notifyAdvisorOfOpenSchedules({
      advisor, term, days: 3, deadline, students: [advising],
    }), 1);
    assert.equal(await notifyCoordinatorOfOpenSchedules({
      coordinator, term, days: 3, deadline, openCount: 2, unassignedCount: 1,
    }), 1);
    await settle();
    assert.equal((await inbox(advisor)).length, 1);
    assert.equal((await inbox(coordinator)).length, 1);
    assert.equal(emails.length, 2);
  });

  await t.test('when the student cannot be notified, their advisor is not told about a payment either', async () => {
    await reset();
    assert.equal(await notifyPaymentSucceeded({ student: inactive, amount: 800, method: 'wallet' }), 0);
    assert.equal(await notifyDeferredChargeConfirmed({
      student: inactive, amount: 800, installment: 'the Spring installment',
    }), 0);
    assert.equal(await Notification.countDocuments(), 0);
  });

  await t.test('passing an id works the same as passing a loaded document', async () => {
    await reset();
    assert.equal(await notifyScheduleProcessed({ student: advising._id }), 1);
    assert.equal(await notifyAdvisorAssigned({ advisor: advisor._id, student: advising._id }), 1);
    assert.equal((await inbox(advising)).length, 1);
    assert.equal((await inbox(advisor)).length, 1);
  });
});
