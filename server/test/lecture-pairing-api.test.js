import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Admin from '../models/admin.js';
import Coordinator from '../models/coordinator.js';
import Student from '../models/student.js';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import Notification from '../models/notification.js';
import Slot from '../models/slot.js';

// Sprint 1 feedback: Coordinators pair tutorials and labs with lecture groups; clashes are allowed but reported
test('lecture pairing API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('lecture_pairing_test'));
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
  // Admin notices are written after the response is sent
  const waitForNotifications = async (userId, count) => {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      if (await Notification.countDocuments({ userId }) >= count) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Mona Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const student = await Student.create({
    fullName: 'Student', email: 'student1@student.guc.edu.eg', passwordHash,
    studentId: '64-10001', studentType: 'Normal', major: 'CS', currentSemester: 5,
  });

  const day = 86400000;
  const start = Date.now() - day;
  const term = await AcademicTerm.create({
    season: 'Winter', academicYear: '2026/2027', termStart: new Date(start), termEnd: new Date(start + 120 * day),
    teachingStart: new Date(start), teachingEnd: new Date(start + 100 * day),
    advisingDeadline: new Date(start + 10 * day), swapDeadline: new Date(start + 20 * day), createdBy: admin._id,
  });
  const instructor = await Instructor.create({ fullName: 'Dr. Test', email: 'instructor@guc.edu.eg' });
  const course = await Course.create({
    code: 'CSEN 501', name: 'Databases', creditHours: 4, type: 'core', lectureHours: 2, tutorialHours: 2, labHours: 0,
    studyPlan: [{ major: 'CS', semester: 5 }], offeringSeasons: ['Winter'], createdBy: admin._id,
  });
  const offering = await CourseOffering.create({
    courseId: course._id, termId: term._id, instructorIds: [instructor._id],
    eligibleGroups: [{ major: 'CS', semester: 5 }], isPublished: false, createdBy: admin._id,
  });
  const session = (dayName, startTime, endTime, room) => [{ day: dayName, startTime, endTime, room }];
  const lecture1 = await Slot.create({ offeringId: offering._id, type: 'Lecture', groupNumber: 1, sessions: session('Saturday', '08:15', '09:45', 'H1'), maxCapacity: 100 });
  await Slot.create({ offeringId: offering._id, type: 'Lecture', groupNumber: 2, sessions: session('Sunday', '08:15', '09:45', 'H2'), maxCapacity: 100 });
  const tutorial = await Slot.create({ offeringId: offering._id, type: 'Tutorial', groupNumber: 1, lectureGroup: 1, sessions: session('Saturday', '10:00', '11:30', 'C7.01'), maxCapacity: 25 });
  const path = `/api/lecture-pairings/${offering._id}/slots/${tutorial._id}`;

  await t.test('a coordinator reads offerings of a term', async () => {
    const list = await call('GET', `/api/lecture-pairings?termId=${term._id}`, coordinator);
    assert.equal(list.status, 200);
    const detail = await call('GET', `/api/lecture-pairings/${offering._id}`, coordinator);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.slots.length, 3);
  });

  await t.test('a coordinator pairs a tutorial with another lecture group without a notice', async () => {
    const result = await call('PATCH', path, coordinator, { lectureGroup: 2 });
    assert.equal(result.status, 200);
    assert.equal((await Slot.findById(tutorial._id).lean()).lectureGroup, 2);
    assert.equal(await Notification.countDocuments({ userId: admin._id }), 0);
  });

  await t.test('only the pairing changes, never times or rooms', async () => {
    const result = await call('PATCH', path, coordinator, { lectureGroup: 1, sessions: session('Monday', '08:15', '09:45', 'X1') });
    assert.equal(result.status, 200);
    const saved = await Slot.findById(tutorial._id).lean();
    assert.equal(saved.lectureGroup, 1);
    assert.equal(saved.sessions[0].day, 'Saturday');
  });

  await t.test('a clashing pairing is saved and every administrator is notified', async () => {
    await Slot.updateOne({ _id: tutorial._id }, { $set: { sessions: session('Sunday', '09:00', '10:00', 'C7.01') } });
    const result = await call('PATCH', path, coordinator, { lectureGroup: 2 });
    assert.equal(result.status, 200);
    await waitForNotifications(admin._id, 1);
    const [notice] = await Notification.find({ userId: admin._id }).lean();
    assert.match(notice.message, /Mona Coordinator paired CSEN 501 Tutorial group 1 with Lecture group 2/);
    assert.match(notice.message, /Sunday/);
  });

  await t.test('a missing lecture group or a lecture slot is refused', async () => {
    assert.equal((await call('PATCH', path, coordinator, { lectureGroup: 9 })).status, 400);
    assert.equal((await call('PATCH', `/api/lecture-pairings/${offering._id}/slots/${lecture1._id}`, coordinator, { lectureGroup: 2 })).status, 400);
  });

  await t.test('invalid ids and bodies are refused', async () => {
    assert.equal((await call('PATCH', `/api/lecture-pairings/bad/slots/${tutorial._id}`, coordinator, { lectureGroup: 1 })).status, 400);
    assert.equal((await call('PATCH', path, coordinator, {})).status, 400);
  });

  await t.test('administrators may pair too; students may not', async () => {
    assert.equal((await call('PATCH', path, admin, { lectureGroup: 1 })).status, 200);
    assert.equal((await call('PATCH', path, student, { lectureGroup: 2 })).status, 403);
    assert.equal((await call('GET', `/api/lecture-pairings/${offering._id}`, student)).status, 403);
  });
});
