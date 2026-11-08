import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import Notification from '../models/notification.js';
import Slot from '../models/slot.js';
import SlotChangeRequest from '../models/slot-change-request.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';

test('slot-change request requirements 40–42', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('slot_change_request_test'));

  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));

  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, actor, body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(actor && { Cookie: `token=${jwt.sign({ id: String(actor._id) }, process.env.JWT_SECRET)}` }),
        ...(body && { 'Content-Type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  };

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({ fullName: 'Advisor', email: 'advisor@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const student = await Student.create({
    fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg', passwordHash, studentId: '64-12345',
    studentType: 'Advising', major: 'CS', currentSemester: 5, advisorId: advisor._id,
  });
  const otherStudent = await Student.create({
    fullName: 'Mona Adel', email: 'mona.adel@student.guc.edu.eg', passwordHash, studentId: '64-54321',
    studentType: 'Advising', major: 'CS', currentSemester: 5, advisorId: advisor._id,
  });
  const normalStudent = await Student.create({
    fullName: 'Normal Student', email: 'normal@student.guc.edu.eg', passwordHash, studentId: '64-22222',
    studentType: 'Normal', major: 'CS', currentSemester: 5,
  });

  const day = 86400000;
  const term = await AcademicTerm.create({
    season: 'Winter', academicYear: '2026/2027', termStart: new Date(Date.now() - 20 * day),
    termEnd: new Date(Date.now() + 100 * day), teachingStart: new Date(Date.now() - 10 * day),
    teachingEnd: new Date(Date.now() + 80 * day), advisingDeadline: new Date(Date.now() + 10 * day),
    swapDeadline: new Date(Date.now() + 20 * day), createdBy: admin._id,
  });
  const instructor = await Instructor.create({ fullName: 'Dr. Test', email: 'instructor@guc.edu.eg' });
  const course = await Course.create({
    code: 'CSEN 501', name: 'Test Course', creditHours: 4, type: 'core',
    studyPlan: [{ major: 'CS', semester: 5 }], offeringSeasons: ['Winter'], createdBy: admin._id,
  });
  const offering = await CourseOffering.create({
    courseId: course._id, termId: term._id, instructorIds: [instructor._id],
    eligibleGroups: [{ major: 'CS', semester: 5 }], isPublished: true, createdBy: admin._id,
  });
  const makeSlot = (groupNumber, dayName) => Slot.create({
    offeringId: offering._id, type: 'Tutorial', groupNumber, lectureGroup: 1,
    sessions: [{ day: dayName, startTime: '10:00', endTime: '11:30', room: 'C7.01' }], maxCapacity: 30,
  });
  const [currentSlot, replacementSlot] = await Promise.all([makeSlot(1, 'Saturday'), makeSlot(2, 'Sunday')]);
  await StudentSchedule.create({
    studentId: student._id, termId: term._id, slotIds: [currentSlot._id], status: 'Ready for Student Review',
  });
  await StudentSchedule.create({
    studentId: otherStudent._id, termId: term._id, slotIds: [currentSlot._id], status: 'Ready for Student Review',
  });

  await t.test('Req 40 creates only for an advising student with a review-ready schedule before the deadline', async () => {
    const created = await call('POST', '/api/slot-change-requests/me', student, {
      currentSlotId: String(currentSlot._id), note: 'Sunday is preferred.',
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.request.status, 'Pending');
    assert.equal(created.body.request.currentSlot.course.code, 'CSEN 501');
    assert.equal(created.body.request.currentSlot.groupNumber, 1);
    assert.equal(created.body.request.note, 'Sunday is preferred.');
    assert.equal(await StudentWorkflowEvent.countDocuments({ studentId: student._id, scope: 'changeRequest', state: 'Pending' }), 1);
    assert.equal(await Notification.countDocuments({ userId: advisor._id }), 1);

    assert.equal((await call('POST', '/api/slot-change-requests/me', normalStudent, { currentSlotId: String(currentSlot._id) })).status, 403);
    assert.equal((await call('POST', '/api/slot-change-requests/me', coordinator, { currentSlotId: String(currentSlot._id) })).status, 403);
    assert.equal((await call('POST', '/api/slot-change-requests/me', student, { currentSlotId: String(replacementSlot._id) })).status, 400);

    await StudentSchedule.updateOne({ studentId: student._id, termId: term._id }, { $set: { status: 'Draft' } });
    assert.equal((await call('POST', '/api/slot-change-requests/me', student, { currentSlotId: String(currentSlot._id) })).status, 409);
    await StudentSchedule.updateOne({ studentId: student._id, termId: term._id }, { $set: { status: 'Ready for Student Review' } });

    await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: new Date(Date.now() - 3 * day) } });
    const late = await call('POST', '/api/slot-change-requests/me', student, { currentSlotId: String(currentSlot._id) });
    assert.equal(late.status, 409);
    assert.match(late.body.message, /deadline has passed/i);
    await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: new Date(Date.now() + 10 * day) } });
  });

  await t.test('Req 41 lists only my requests and includes staff responses and approved replacement details', async () => {
    const approved = await SlotChangeRequest.create({
      studentId: student._id, termId: term._id, currentSlotId: currentSlot._id,
      replacementSlotId: replacementSlot._id, status: 'Approved', responseNote: 'Moved to Sunday.',
    });
    await SlotChangeRequest.create({ studentId: otherStudent._id, termId: term._id, currentSlotId: currentSlot._id });

    const result = await call('GET', '/api/slot-change-requests/me', student);
    assert.equal((await call('GET', '/api/slot-change-requests/me', null)).status, 401);
    assert.equal(result.status, 200);
    assert.equal(result.body.items.length, 2);
    const item = result.body.items.find(({ id }) => id === String(approved._id));
    assert.equal(item.status, 'Approved');
    assert.equal(item.responseNote, 'Moved to Sunday.');
    assert.equal(item.currentSlot.course.code, 'CSEN 501');
    assert.equal(item.replacementSlot.groupNumber, 2);
    assert.equal(item.replacementSlot.sessions[0].day, 'Sunday');
    assert.equal((await call('GET', '/api/slot-change-requests/me', normalStudent)).status, 403);
    assert.equal((await call('GET', '/api/slot-change-requests/me', coordinator)).status, 403);
  });

  await t.test('Req 42 withdraws only my pending request and only one concurrent withdrawal succeeds', async () => {
    const pending = await SlotChangeRequest.create({
      studentId: student._id, termId: term._id, currentSlotId: currentSlot._id,
    });
    const [first, second] = await Promise.all([
      call('PATCH', `/api/slot-change-requests/me/${pending._id}/withdraw`, student),
      call('PATCH', `/api/slot-change-requests/me/${pending._id}/withdraw`, student),
    ]);
    assert.deepEqual([first.status, second.status].sort(), [200, 409]);
    assert.equal((await SlotChangeRequest.findById(pending._id).lean()).status, 'Withdrawn');
    assert.equal(await StudentWorkflowEvent.countDocuments({
      studentId: student._id, referenceId: String(pending._id), scope: 'changeRequest', state: 'Resolved',
    }), 1);

    const someoneElses = await SlotChangeRequest.create({
      studentId: otherStudent._id, termId: term._id, currentSlotId: currentSlot._id,
    });
    assert.equal((await call('PATCH', `/api/slot-change-requests/me/${someoneElses._id}/withdraw`, student)).status, 403);
    const approved = await SlotChangeRequest.create({
      studentId: student._id, termId: term._id, currentSlotId: currentSlot._id, status: 'Approved',
    });
    assert.equal((await call('PATCH', `/api/slot-change-requests/me/${approved._id}/withdraw`, student)).status, 409);
    assert.equal((await call('PATCH', '/api/slot-change-requests/me/not-an-id/withdraw', student)).status, 400);
  });
});
