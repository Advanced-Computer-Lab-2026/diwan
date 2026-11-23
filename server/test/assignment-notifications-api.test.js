import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import AcademicTerm from '../models/academic-term.js';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import Notification from '../models/notification.js';
import ScheduleTemplate from '../models/schedule-template.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';

// Req 119 (advisor assigned) and req 30 (study group assigned) notify in-app and by email
test('assignment notifications', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  delete process.env.SMTP_HOST;
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('assignment_notifications_test'));
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, actor, body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        Cookie: `token=${jwt.sign({ id: String(actor._id) }, process.env.JWT_SECRET)}`,
        ...(body && { 'Content-Type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  };
  const emails = [];
  // Emails are sent after the response, without being awaited; wait for them
  const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
  t.mock.method(console, 'log', (text) => emails.push(text));
  const inbox = async (user) => (await Notification.find({ userId: user._id }).sort({ _id: 1 }).lean()).map(({ message, link }) => ({ message, link }));

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({ fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const [advising, normal] = await Student.create([
    { fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg', passwordHash, studentId: '64-12345', studentType: 'Advising', major: 'CS', currentSemester: 5 },
    { fullName: 'Ziad Hesham', email: 'ziad.hesham@student.guc.edu.eg', passwordHash, studentId: '64-10458', studentType: 'Normal', major: 'CS', currentSemester: 5 },
  ]);

  await t.test('assigning an advisor notifies the advisor in-app and by email', async () => {
    const { status } = await call('PUT', `/api/advisors/assignments/${advising.studentId}`, coordinator, { advisorEmail: advisor.email });
    assert.equal(status, 200);
    assert.deepEqual(await inbox(advisor), [{ message: 'You were assigned Sara Ali (64-12345) as an advising student.', link: '/students/64-12345' }]);
    await settle();
    const email = emails.find((text) => text.includes('To: rania.fouad@guc.edu.eg'));
    assert.match(email, /Subject: Diwan: An advising student was assigned to you/);
    assert.match(email, /\/students\/64-12345/);
  });

  await t.test('assigning and moving a normal student between study groups notifies them', async () => {
    const day = 86400000;
    const term = await AcademicTerm.create({
      season: 'Winter', academicYear: '2026/2027', termStart: new Date(Date.now() - day), termEnd: new Date(Date.now() + 100 * day),
      teachingStart: new Date(Date.now() - day), teachingEnd: new Date(Date.now() + 90 * day),
      advisingDeadline: new Date(Date.now() + 10 * day), swapDeadline: new Date(Date.now() + 10 * day), createdBy: admin._id,
    });
    const instructor = await Instructor.create({ fullName: 'Dr. Test', email: 'instructor@guc.edu.eg' });
    const course = await Course.create({ code: 'CSEN 501', name: 'Databases', creditHours: 4, type: 'core', studyPlan: [{ major: 'CS', semester: 5 }], offeringSeasons: ['Winter'], createdBy: admin._id });
    const offering = await CourseOffering.create({ courseId: course._id, termId: term._id, instructorIds: [instructor._id], eligibleGroups: [{ major: 'CS', semester: 5 }], isPublished: true, createdBy: admin._id });
    const slot = (type, groupNumber, day) => Slot.create({
      offeringId: offering._id, type, groupNumber, lectureGroup: type === 'Lecture' ? null : 1,
      sessions: [{ day, startTime: '08:30', endTime: '10:00', room: `C7.0${groupNumber}` }], maxCapacity: 30,
    });
    const lecture = await slot('Lecture', 1, 'Saturday');
    const [tutorial1, tutorial2] = [await slot('Tutorial', 1, 'Sunday'), await slot('Tutorial', 2, 'Monday')];
    const template = (tutorialGroup, tutorial) => ScheduleTemplate.create({
      termId: term._id, major: 'CS', semester: 5, lectureGroup: 1, tutorialGroup, slotIds: [lecture._id, tutorial._id], isPublished: true, createdBy: coordinator._id,
    });
    const [group1, group2] = [await template(1, tutorial1), await template(2, tutorial2)];

    const first = await call('POST', `/api/schedule-templates/${group1._id}/students`, coordinator, { studentIds: [String(normal._id)] });
    assert.equal(first.status, 200);
    assert.equal(first.body[0].ok, true);
    const moved = await call('POST', `/api/schedule-templates/${group2._id}/students`, coordinator, { studentIds: [String(normal._id)] });
    assert.equal(moved.body[0].ok, true);

    assert.deepEqual(await inbox(normal), [
      { message: 'You were assigned to CS semester 5, Group 1 · Tutorial 1. Your weekly schedule is ready.', link: `/schedule?termId=${term._id}` },
      { message: 'You were moved from Group 1 · Tutorial 1 to CS semester 5, Group 1 · Tutorial 2. Your new weekly schedule is ready.', link: `/schedule?termId=${term._id}` },
    ]);
    await settle();
    assert.equal(emails.filter((text) => text.includes('To: ziad.hesham@student.guc.edu.eg')).length, 2);
  });
});
