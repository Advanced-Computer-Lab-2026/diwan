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
  notifyExtraHoursRequested,
  notifyFinancialReversalRequested,
  notifyGraduationPlanAccepted,
  notifyGraduationPlanDecided,
  notifyPaymentSucceeded,
  notifyScheduleReopened,
  notifySlotChangeDecided,
  notifySlotChangeSubmitted,
  notifySlotChangeWithdrawn,
  notifyStudyGroupAssigned,
  notifySwapCompleted,
  notifySwapRequestOpened,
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
});
