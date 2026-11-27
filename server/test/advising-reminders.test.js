import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import AcademicTerm from '../models/academic-term.js';
import Admin from '../models/admin.js';
import AdvisingReminder from '../models/advising-reminder.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Notification from '../models/notification.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import { sendAdvisingReminders } from '../services/advising-reminders.js';

// Req 121: reminders before the advising deadline for schedules that remain open
test('advising-deadline reminders', async (t) => {
  process.env.NODE_ENV = 'test';
  delete process.env.SMTP_HOST;
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('advising_reminders_test'));
  const emails = [];
  // Emails are sent after the response, without being awaited; wait for them
  const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
  t.mock.method(console, 'log', (text) => emails.push(text));
  const inbox = async (user) => (await Notification.find({ userId: user._id }).sort({ _id: 1 }).lean()).map(({ message, link }) => ({ message, link }));
  const cairo = (date, time = '12:00') => new Date(`${date}T${time}:00+02:00`);

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const [advisorA, advisorB] = await Advisor.create([
    { fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', passwordHash, inAdvisingSystem: true },
    { fullName: 'Sherif Galal', email: 'sherif.galal@guc.edu.eg', passwordHash, inAdvisingSystem: true },
  ]);
  const [coordinatorOne, coordinatorTwo, inactiveCoordinator] = await Coordinator.create([
    { fullName: 'Coordinator One', email: 'coordinator.one@guc.edu.eg', passwordHash },
    { fullName: 'Coordinator Two', email: 'coordinator.two@guc.edu.eg', passwordHash },
    { fullName: 'Coordinator Off', email: 'coordinator.off@guc.edu.eg', passwordHash, isActive: false },
  ]);
  // Winter deadline: Cairo midnight of 10 Nov 2026, so 7 Nov is "3 days before"
  const winter = await AcademicTerm.create({
    season: 'Winter', academicYear: '2026/2027', termStart: cairo('2026-11-01', '00:00'), termEnd: cairo('2027-01-31', '00:00'),
    teachingStart: cairo('2026-11-15', '00:00'), teachingEnd: cairo('2027-01-20', '00:00'),
    advisingDeadline: cairo('2026-11-10', '00:00'), swapDeadline: cairo('2026-11-20', '00:00'), createdBy: admin._id,
  });
  const student = (n, extra) => ({
    fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`, passwordHash, studentId: `64-1000${n}`,
    studentType: 'Advising', major: 'CS', currentSemester: 5, ...extra,
  });
  const students = await Student.create([
    student(1, { advisorId: advisorA._id }), // no schedule yet: open
    student(2, { advisorId: advisorA._id }), // Draft: open
    student(3, { advisorId: advisorA._id }), // Processed
    student(4, { advisorId: advisorB._id }), // Processed: advisor B has nothing open
    student(5), // no advisor, Draft: open
    student(6, { advisorId: advisorA._id, isActive: false }), // deactivated: ignored
    student(7, { studentType: 'Normal' }), // normal students are not advised
  ]);
  const schedule = (index, status, term = winter) => ({ studentId: students[index]._id, termId: term._id, status });
  await StudentSchedule.create([schedule(1, 'Draft'), schedule(2, 'Processed'), schedule(3, 'Processed'), schedule(4, 'Draft'), schedule(5, 'Draft')]);

  const advisorMessage = (days) => ({
    message: `The advising deadline for Winter 2026/2027 is ${days} (10 Nov 2026). 2 of your assigned students still have open schedules: Student 1 (64-10001), Student 2 (64-10002).`,
    link: '/students?advisor=me',
  });
  const coordinatorMessage = (days) => ({
    message: `The advising deadline for Winter 2026/2027 is ${days} (10 Nov 2026). 3 advising schedules are still open, and 1 advising student has no advisor.`,
    link: '/students?studentType=Advising',
  });

  await t.test('nothing is sent more than 7 days before the deadline', async () => {
    assert.equal(await sendAdvisingReminders(cairo('2026-11-02')), 0);
  });

  await t.test('a late 7-day reminder goes to advisors with open schedules and every active coordinator', async () => {
    assert.equal(await sendAdvisingReminders(cairo('2026-11-05')), 3);
    assert.deepEqual(await inbox(advisorA), [advisorMessage('in 5 days')]);
    assert.deepEqual(await inbox(advisorB), []);
    assert.deepEqual(await inbox(coordinatorOne), [coordinatorMessage('in 5 days')]);
    assert.deepEqual(await inbox(coordinatorTwo), [coordinatorMessage('in 5 days')]);
    assert.deepEqual(await inbox(inactiveCoordinator), []);
    await settle();
    assert.equal(emails.length, 3);
    assert.match(emails[0], /Subject: Diwan: Reminder: the advising deadline is in 5 days/);
  });

  await t.test('checking again the same day or the next sends nothing new', async () => {
    assert.equal(await sendAdvisingReminders(cairo('2026-11-05', '18:00')), 0);
    assert.equal(await sendAdvisingReminders(cairo('2026-11-06')), 0);
  });

  await t.test('a missed 3-day reminder is sent once, two days before', async () => {
    assert.equal(await sendAdvisingReminders(cairo('2026-11-08')), 3);
    assert.deepEqual((await inbox(advisorA)).at(-1), advisorMessage('in 2 days'));
    assert.equal(await sendAdvisingReminders(cairo('2026-11-08', '20:00')), 0);
  });

  await t.test('two checks at once send the 1-day reminder only once', async () => {
    const [first, second] = await Promise.all([sendAdvisingReminders(cairo('2026-11-09')), sendAdvisingReminders(cairo('2026-11-09'))]);
    assert.equal(first + second, 3);
    assert.deepEqual((await inbox(advisorA)).at(-1), advisorMessage('tomorrow'));
    assert.deepEqual((await inbox(coordinatorOne)).at(-1), coordinatorMessage('tomorrow'));
    assert.equal(await AdvisingReminder.countDocuments({ termId: winter._id, daysBefore: 1 }), 3);
  });

  await t.test('nothing is sent on or after the deadline day', async () => {
    assert.equal(await sendAdvisingReminders(cairo('2026-11-10')), 0);
    assert.equal(await sendAdvisingReminders(cairo('2026-11-11')), 0);
    assert.equal((await inbox(advisorA)).length, 3);
  });

  await t.test('a term where every advising schedule is processed reminds no one', async () => {
    const spring = await AcademicTerm.create({
      season: 'Spring', academicYear: '2026/2027', termStart: cairo('2027-02-01', '00:00'), termEnd: cairo('2027-06-30', '00:00'),
      teachingStart: cairo('2027-02-15', '00:00'), teachingEnd: cairo('2027-06-15', '00:00'),
      advisingDeadline: cairo('2027-02-10', '00:00'), swapDeadline: cairo('2027-02-20', '00:00'), createdBy: admin._id,
    });
    await StudentSchedule.create([0, 1, 2, 3, 4].map((index) => schedule(index, 'Processed', spring)));
    assert.equal(await sendAdvisingReminders(cairo('2027-02-07')), 0);
    assert.equal(await AdvisingReminder.countDocuments({ termId: spring._id }), 0);
  });
});
