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
  const otherAdvisor = await Advisor.create({ fullName: 'Other Advisor', email: 'other.advisor@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const student = await Student.create({
    fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg', passwordHash, studentId: '64-12345',
    studentType: 'Advising', major: 'CS', currentSemester: 5, advisorId: advisor._id,
  });
  const otherStudent = await Student.create({
    fullName: 'Mona Adel', email: 'mona.adel@student.guc.edu.eg', passwordHash, studentId: '64-54321',
    studentType: 'Advising', major: 'CS', currentSemester: 5, advisorId: otherAdvisor._id,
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
  const mathCourse = await Course.create({
    code: 'MATH 501', name: 'Math Course', creditHours: 4, type: 'core',
    studyPlan: [{ major: 'CS', semester: 5 }], offeringSeasons: ['Winter'], createdBy: admin._id,
  });
  const [offering, mathOffering] = await Promise.all([CourseOffering.create({
    courseId: course._id, termId: term._id, instructorIds: [instructor._id],
    eligibleGroups: [{ major: 'CS', semester: 5 }], isPublished: true, createdBy: admin._id,
  }), CourseOffering.create({
    courseId: mathCourse._id, termId: term._id, instructorIds: [instructor._id],
    eligibleGroups: [{ major: 'CS', semester: 5 }], isPublished: true, createdBy: admin._id,
  })]);
  const makeSlot = (groupNumber, dayName, { maxCapacity = 30, assignedCount = 0 } = {}) => Slot.create({
    offeringId: offering._id, type: 'Tutorial', groupNumber, lectureGroup: 1,
    sessions: [{ day: dayName, startTime: '10:00', endTime: '11:30', room: 'C7.01' }], maxCapacity, assignedCount,
  });
  const [currentSlot, replacementSlot, clearReplacementSlot, mathSlot] = await Promise.all([
    makeSlot(1, 'Saturday', { assignedCount: 2 }),
    makeSlot(2, 'Sunday'),
    makeSlot(3, 'Monday', { maxCapacity: 1 }),
    Slot.create({
      offeringId: mathOffering._id, type: 'Lecture', groupNumber: 1,
      sessions: [{ day: 'Sunday', startTime: '10:30', endTime: '12:00', room: 'C7.02' }],
      maxCapacity: 30, assignedCount: 1,
    }),
  ]);
  await StudentSchedule.create({
    studentId: student._id, termId: term._id, slotIds: [currentSlot._id, mathSlot._id], status: 'Ready for Student Review',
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

  let otherRequest;
  await t.test('Req 41 lists only my requests and includes staff responses and approved replacement details', async () => {
    const approved = await SlotChangeRequest.create({
      studentId: student._id, termId: term._id, currentSlotId: currentSlot._id,
      replacementSlotId: replacementSlot._id, status: 'Approved', responseNote: 'Moved to Sunday.',
    });
    otherRequest = await SlotChangeRequest.create({ studentId: otherStudent._id, termId: term._id, currentSlotId: currentSlot._id });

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

  let initialRequestId;
  await t.test('Reqs 43-45 scope Advisors to assigned students and support search and filters', async () => {
    const advisorList = await call('GET', '/api/slot-change-requests?q=Sara', advisor);
    assert.equal(advisorList.status, 200);
    assert.equal(advisorList.body.total, 2);
    assert.ok(advisorList.body.items.every((item) => item.student.studentId === student.studentId));

    const byCourse = await call('GET', '/api/slot-change-requests?course=CSEN%20501', advisor);
    assert.equal(byCourse.body.total, 2);
    const byStatus = await call('GET', '/api/slot-change-requests?status=Approved', advisor);
    assert.equal(byStatus.body.total, 1);
    const today = new Date().toISOString().slice(0, 10);
    const byDate = await call('GET', `/api/slot-change-requests?from=${today}&to=${today}`, advisor);
    assert.equal(byDate.body.total, 2);

    const coordinatorList = await call('GET', '/api/slot-change-requests', coordinator);
    assert.equal(coordinatorList.body.total, 3);
    const byAdvisor = await call('GET', `/api/slot-change-requests?advisor=${otherAdvisor._id}`, coordinator);
    assert.equal(byAdvisor.body.total, 1);
    assert.equal(byAdvisor.body.items[0].student.studentId, otherStudent.studentId);

    const wrongAdvisor = await call('GET', '/api/slot-change-requests', otherAdvisor);
    assert.ok(wrongAdvisor.body.items.every((item) => item.student.studentId === otherStudent.studentId));
    const removedAdvisor = await Advisor.create({ fullName: 'Removed Advisor', email: 'removed.advisor@guc.edu.eg', passwordHash, inAdvisingSystem: false });
    assert.equal((await call('GET', '/api/slot-change-requests', removedAdvisor)).status, 403);
    assert.equal((await call('GET', '/api/slot-change-requests', normalStudent)).status, 403);
  });

  await t.test('Reqs 46-47 scope request details and compare available seats and schedule clashes', async () => {
    const mine = await SlotChangeRequest.findOne({ studentId: student._id, status: 'Pending' }).lean();
    initialRequestId = String(mine._id);
    const detail = await call('GET', `/api/slot-change-requests/${initialRequestId}`, advisor);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.request.student.studentId, student.studentId);
    assert.equal(detail.body.canApprove, true);
    const alternatives = detail.body.alternatives;
    assert.equal(alternatives.find((slot) => slot.id === String(replacementSlot._id)).remainingCapacity, 30);
    assert.match(alternatives.find((slot) => slot.id === String(replacementSlot._id)).clashes[0], /MATH 501 Lecture group 1/);
    assert.deepEqual(alternatives.find((slot) => slot.id === String(clearReplacementSlot._id)).clashes, []);
    assert.equal((await call('GET', `/api/slot-change-requests/${otherRequest._id}`, advisor)).status, 403);
    assert.equal((await call('GET', `/api/slot-change-requests/${otherRequest._id}`, coordinator)).status, 200);
    assert.equal((await call('GET', '/api/slot-change-requests/not-an-id', coordinator)).status, 400);
  });

  await t.test('Req 48 approves once with a conditional seat and schedule swap, and can reject with a note', async () => {
    const path = `/api/slot-change-requests/${initialRequestId}/decision`;
    const [first, second] = await Promise.all([
      call('PATCH', path, advisor, { decision: 'Approved', replacementSlotId: String(clearReplacementSlot._id), responseNote: 'Moved to Monday.' }),
      call('PATCH', path, coordinator, { decision: 'Approved', replacementSlotId: String(clearReplacementSlot._id), responseNote: 'Moved to Monday.' }),
    ]);
    assert.deepEqual([first.status, second.status].sort(), [200, 409]);
    assert.equal((await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).lean()).status, 'Ready for Student Review');
    assert.equal((await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).lean()).slotIds.some((id) => String(id) === String(clearReplacementSlot._id)), true);
    assert.equal((await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).lean()).slotIds.some((id) => String(id) === String(currentSlot._id)), false);
    assert.equal((await Slot.findById(clearReplacementSlot._id).lean()).assignedCount, 1);
    assert.equal((await Slot.findById(currentSlot._id).lean()).assignedCount, 1);
    assert.equal((await SlotChangeRequest.findById(initialRequestId).lean()).status, 'Approved');
    assert.equal(await StudentWorkflowEvent.countDocuments({ referenceId: initialRequestId, state: 'Resolved' }), 1);

    const rejected = await call('PATCH', `/api/slot-change-requests/${otherRequest._id}/decision`, coordinator, {
      decision: 'Rejected', responseNote: 'No suitable alternative is available.',
    });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.body.request.status, 'Rejected');
    assert.equal(rejected.body.request.responseNote, 'No suitable alternative is available.');
    assert.equal((await call('PATCH', `/api/slot-change-requests/${otherRequest._id}/decision`, otherAdvisor, {
      decision: 'Rejected',
    })).status, 409);
  });

  await t.test('Req 48 rechecks clashes and the last seat, updates both capacities once, and does not process the schedule', async () => {
    const held = await makeSlot(4, 'Thursday', { assignedCount: 1 });
    const full = await makeSlot(5, 'Wednesday', { maxCapacity: 1, assignedCount: 1 });
    const lastSeat = await makeSlot(6, 'Thursday', { maxCapacity: 1 });
    await StudentSchedule.updateOne(
      { studentId: student._id, termId: term._id },
      { $set: { slotIds: [held._id, mathSlot._id], status: 'Ready for Student Review' } },
    );
    const clashRequest = await SlotChangeRequest.create({
      studentId: student._id, termId: term._id, currentSlotId: held._id,
    });

    const clashing = await call('PATCH', `/api/slot-change-requests/${clashRequest._id}/decision`, advisor, {
      decision: 'Approved', replacementSlotId: String(replacementSlot._id),
    });
    assert.equal(clashing.status, 409);
    assert.match(clashing.body.message, /clash/i);
    assert.equal((await SlotChangeRequest.findById(clashRequest._id).lean()).status, 'Pending');
    assert.equal((await Slot.findById(held._id).lean()).assignedCount, 1);
    assert.equal((await Slot.findById(replacementSlot._id).lean()).assignedCount, 0);
    let schedule = await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).lean();
    assert.equal(schedule.status, 'Ready for Student Review');
    assert.equal(schedule.slotIds.some((id) => String(id) === String(held._id)), true);

    const noSeat = await call('PATCH', `/api/slot-change-requests/${clashRequest._id}/decision`, advisor, {
      decision: 'Approved', replacementSlotId: String(full._id),
    });
    assert.equal(noSeat.status, 409);
    assert.match(noSeat.body.message, /seat/i);
    assert.equal((await Slot.findById(full._id).lean()).assignedCount, 1);
    assert.equal((await Slot.findById(held._id).lean()).assignedCount, 1);
    assert.equal((await SlotChangeRequest.findById(clashRequest._id).lean()).status, 'Pending');

    const otherPending = await SlotChangeRequest.create({
      studentId: otherStudent._id, termId: term._id, currentSlotId: currentSlot._id,
    });
    const heldBefore = (await Slot.findById(held._id).lean()).assignedCount;
    const currentBefore = (await Slot.findById(currentSlot._id).lean()).assignedCount;
    const [first, second] = await Promise.all([
      call('PATCH', `/api/slot-change-requests/${clashRequest._id}/decision`, advisor, {
        decision: 'Approved', replacementSlotId: String(lastSeat._id),
      }),
      call('PATCH', `/api/slot-change-requests/${otherPending._id}/decision`, coordinator, {
        decision: 'Approved', replacementSlotId: String(lastSeat._id),
      }),
    ]);
    assert.deepEqual([first.status, second.status].sort(), [200, 409]);
    const seat = await Slot.findById(lastSeat._id).lean();
    assert.equal(seat.assignedCount, 1);
    assert.ok(seat.assignedCount <= seat.maxCapacity);
    const [sara, mona] = await Promise.all([
      StudentSchedule.findOne({ studentId: student._id, termId: term._id }).lean(),
      StudentSchedule.findOne({ studentId: otherStudent._id, termId: term._id }).lean(),
    ]);
    const holders = [sara, mona].filter((item) => item.slotIds.some((id) => String(id) === String(lastSeat._id)));
    assert.equal(holders.length, 1);
    assert.equal(sara.status, 'Ready for Student Review');
    assert.equal(mona.status, 'Ready for Student Review');
    const winnerIsSara = sara.slotIds.some((id) => String(id) === String(lastSeat._id));
    assert.equal((await Slot.findById(held._id).lean()).assignedCount, winnerIsSara ? heldBefore - 1 : heldBefore);
    assert.equal((await Slot.findById(currentSlot._id).lean()).assignedCount, winnerIsSara ? currentBefore : currentBefore - 1);

    const leftover = await SlotChangeRequest.create({
      studentId: student._id, termId: term._id, currentSlotId: mathSlot._id,
    });
    assert.equal((await call('PATCH', `/api/slot-change-requests/${leftover._id}/decision`, advisor, {
      decision: 'Rejected', responseNote: 'No other lecture is offered.',
    })).status, 200);
    schedule = await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).lean();
    assert.equal(schedule.status, 'Ready for Student Review');
    assert.equal(await SlotChangeRequest.countDocuments({ studentId: student._id, status: 'Pending' }), winnerIsSara ? 0 : 1);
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
    // Req 119: the assigned advisor is told once; the student gets one confirmation
    assert.equal(await Notification.countDocuments({ userId: advisor._id, message: /withdrew their slot-change request for CSEN 501/ }), 1);
    assert.equal(await Notification.countDocuments({ userId: student._id, message: /^Your slot-change request for CSEN 501 was withdrawn/ }), 1);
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
