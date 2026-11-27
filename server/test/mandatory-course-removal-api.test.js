import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import MandatoryCourseRemoval from '../models/mandatory-course-removal.js';
import Notification from '../models/notification.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';

// Req 64-69: mandatory-course removal requests
test('mandatory-course removal API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('mandatory_course_removal_test'));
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

  await MandatoryCourseRemoval.init();
  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({ fullName: 'Rania Fouad', email: 'rania@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const otherAdvisor = await Advisor.create({ fullName: 'Other Person', email: 'other@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const removedAdvisor = await Advisor.create({ fullName: 'Removed', email: 'removed@guc.edu.eg', passwordHash, inAdvisingSystem: false });
  const makeStudent = (n, extra = {}) => Student.create({
    fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`, passwordHash,
    studentId: `64-${10000 + n}`, studentType: 'Advising', major: 'CS', currentSemester: 7, gpa: 2, completedHours: 100, advisorId: advisor._id, ...extra,
  });
  const student = await makeStudent(1);
  const senior = await makeStudent(2, { completedHours: 158 });
  const manyFailed = await makeStudent(3);
  const raced = await makeStudent(4);
  const removedStudent = await makeStudent(5, { advisorId: removedAdvisor._id });

  const day = 86400000;
  const term = await AcademicTerm.create({
    season: 'Spring', academicYear: '2026/2027', termStart: new Date(Date.now() + 30 * day), termEnd: new Date(Date.now() + 150 * day),
    teachingStart: new Date(Date.now() + 30 * day), teachingEnd: new Date(Date.now() + 130 * day),
    advisingDeadline: new Date(Date.now() + 10 * day), swapDeadline: new Date(Date.now() + 20 * day), createdBy: admin._id,
  });
  const makeCourse = (code) => Course.create({
    code, name: `Course ${code}`, creditHours: 4, type: 'core', studyPlan: [{ major: 'CS', semester: 4 }], offeringSeasons: ['Spring'], createdBy: admin._id,
  });
  const first = await makeCourse('CSEN 401');
  const second = await makeCourse('MATH 301');
  const third = await makeCourse('PHYS 301');
  const free = await makeCourse('CSEN 999');
  const fail = (owner, course) => AcademicRecord.create({
    studentId: owner._id, courseId: course._id, academicYear: '2024/2025', season: 'Spring', result: 'failed', grade: '5.0',
  });
  await fail(student, first);
  await fail(student, second);
  await fail(senior, first);
  for (const course of [first, second, third]) await fail(manyFailed, course);
  await fail(raced, first);
  await fail(removedStudent, first);

  const send = (actor, owner, course, reason = 'First-makeup eligibility') => call('POST', '/api/mandatory-course-removals', actor, {
    studentId: owner.studentId, courseId: String(course._id), reason, note: 'Reason given by the advisor.',
  });
  const decide = (id, decision, actor = coordinator, responseNote = 'Checked.') =>
    call('PATCH', `/api/mandatory-course-removals/${id}/decision`, actor, { decision, responseNote });
  const list = (query = '') => call('GET', `/api/mandatory-course-removals?${query}`, coordinator);
  const mandatoryCodes = async (owner) => (await call('GET', `/api/mandatory-courses/students/${owner.studentId}`, coordinator))
    .body.courses.map(({ course }) => course.code);
  let firstRemovalId;

  await t.test('only the assigned advisor in the advising system can request', async () => {
    assert.equal((await call('POST', '/api/mandatory-course-removals', null, {})).status, 401);
    assert.equal((await send(coordinator, student, first)).status, 403);
    assert.equal((await send(student, student, first)).status, 403);
    assert.equal((await send(otherAdvisor, student, first)).status, 403);
    assert.equal((await send(removedAdvisor, removedStudent, first)).status, 403);
  });

  await t.test('a request needs a mandatory course and a valid reason', async () => {
    assert.equal((await send(advisor, student, free)).status, 409);
    assert.equal((await send(advisor, student, first, 'Because')).status, 400);
    assert.equal((await call('POST', '/api/mandatory-course-removals', advisor, { studentId: student.studentId, courseId: String(first._id), reason: 'First-makeup eligibility' })).status, 400);
  });

  await t.test('graded reason rules are enforced', async () => {
    assert.match((await send(advisor, student, first, 'Completed more than 157 hours')).body.message, /more than 157/);
    assert.equal((await send(advisor, senior, first, 'Completed more than 157 hours')).status, 201);
    assert.match((await send(advisor, manyFailed, first, 'Second-makeup eligibility')).body.message, /one or two/);
    assert.equal((await send(advisor, manyFailed, first)).status, 201);
  });

  await t.test('the advisor sends a request and it writes a workflow event', async () => {
    const created = await send(advisor, student, first, 'Second-makeup eligibility');
    assert.equal(created.status, 201);
    assert.equal(created.body.removal.status, 'Pending');
    firstRemovalId = created.body.removal.id;
    assert.ok(await StudentWorkflowEvent.exists({ referenceId: firstRemovalId, scope: 'approval', state: 'Pending' }));
    assert.equal((await send(advisor, student, first)).status, 409);
  });

  await t.test('two identical requests at once: only one succeeds', async () => {
    const results = await Promise.all([send(advisor, raced, first), send(advisor, raced, first)]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [201, 409]);
  });

  await t.test('only the Coordinator can list, open and decide', async () => {
    assert.equal((await call('GET', '/api/mandatory-course-removals', advisor)).status, 403);
    assert.equal((await call('GET', `/api/mandatory-course-removals/${firstRemovalId}`, advisor)).status, 403);
    assert.equal((await decide(firstRemovalId, 'Approved', advisor)).status, 403);
    assert.equal((await call('GET', '/api/mandatory-course-removals')).status, 401);
    assert.equal((await call('GET', `/api/mandatory-course-removals/${new mongoose.Types.ObjectId()}`, coordinator)).status, 404);
  });

  await t.test('search covers student ID, course code and advisor name or email', async () => {
    assert.equal((await list()).body.total, 4);
    assert.equal((await list(`q=${student.studentId}`)).body.total, 1);
    assert.equal((await list('q=csen%20401')).body.total, 4);
    assert.equal((await list('q=rania')).body.total, 4);
    assert.equal((await list('q=rania@guc')).body.total, 4);
    assert.equal((await list('q=nobody')).body.total, 0);
    assert.equal((await list()).body.filterOptions.advisors.length, 3);
  });

  await t.test('filters cover advisor, status and submission date', async () => {
    assert.equal((await list(`advisor=${advisor._id}`)).body.total, 4);
    assert.equal((await list(`advisor=${otherAdvisor._id}`)).body.total, 0);
    assert.equal((await list('status=Pending')).body.total, 4);
    assert.equal((await list('status=Approved')).body.total, 0);
    const today = new Date().toISOString().slice(0, 10);
    assert.equal((await list(`from=${today}&to=${today}`)).body.total, 4);
    assert.equal((await list(`to=${today}`)).body.total, 4);
    assert.equal((await list('to=2020-01-01')).body.total, 0);
    assert.equal((await list('status=Nope')).status, 400);
  });

  await t.test('rejection leaves the course mandatory and needs a note', async () => {
    const seniorRequest = (await list(`q=${senior.studentId}`)).body.items[0];
    assert.equal((await decide(seniorRequest.id, 'Rejected', coordinator, '')).status, 400);
    const rejected = await decide(seniorRequest.id, 'Rejected');
    assert.equal(rejected.body.removal.status, 'Rejected');
    assert.equal(rejected.body.removal.decidedBy, 'Coordinator');
    assert.deepEqual(await mandatoryCodes(senior), ['CSEN 401']);
    assert.ok(await StudentWorkflowEvent.exists({ referenceId: seniorRequest.id, state: 'Resolved' }));
    assert.equal((await decide(seniorRequest.id, 'Approved')).status, 409);
  });

  await t.test('approval removes the course from the list and the draft, and gives back seats', async () => {
    const instructor = await Instructor.create({ fullName: 'Dr. Test', email: 'instructor@guc.edu.eg' });
    const offering = await CourseOffering.create({
      courseId: first._id, termId: term._id, instructorIds: [instructor._id], eligibleGroups: [{ major: 'CS', semester: 4 }], isPublished: true, createdBy: admin._id,
    });
    const otherOffering = await CourseOffering.create({
      courseId: second._id, termId: term._id, instructorIds: [instructor._id], eligibleGroups: [{ major: 'CS', semester: 4 }], isPublished: true, createdBy: admin._id,
    });
    const makeSlot = (offeringId, room) => Slot.create({
      offeringId, type: 'Lecture', groupNumber: 1, maxCapacity: 10, assignedCount: 1,
      sessions: [{ day: 'Sunday', startTime: '08:15', endTime: '09:45', room }],
    });
    const slot = await makeSlot(offering._id, 'H1');
    const otherSlot = await makeSlot(otherOffering._id, 'H2');
    await StudentSchedule.create({ studentId: student._id, termId: term._id, courseIds: [first._id, second._id], slotIds: [slot._id, otherSlot._id] });

    const approved = await decide(firstRemovalId, 'Approved');
    assert.equal(approved.status, 200);
    assert.equal(approved.body.removal.status, 'Approved');
    assert.deepEqual(await mandatoryCodes(student), ['MATH 301']);
    const schedule = await StudentSchedule.findOne({ studentId: student._id }).lean();
    assert.deepEqual(schedule.courseIds.map(String), [String(second._id)]);
    assert.deepEqual(schedule.slotIds.map(String), [String(otherSlot._id)]);
    assert.equal((await Slot.findById(slot._id).lean()).assignedCount, 0);
    assert.equal((await Slot.findById(otherSlot._id).lean()).assignedCount, 1);
    const view = await call('GET', `/api/advising-schedules/${student.studentId}`, coordinator);
    assert.deepEqual(view.body.advisingSchedule.mandatoryCourses.map(({ course }) => course.code), ['MATH 301']);
    assert.equal((await send(advisor, student, first)).status, 409);
  });

  await t.test('a processed schedule is left alone', async () => {
    await StudentSchedule.create({ studentId: manyFailed._id, termId: term._id, courseIds: [first._id], status: 'Processed' });
    const request = (await list(`q=${manyFailed.studentId}`)).body.items[0];
    assert.equal((await decide(request.id, 'Approved')).status, 200);
    const schedule = await StudentSchedule.findOne({ studentId: manyFailed._id }).lean();
    assert.deepEqual(schedule.courseIds.map(String), [String(first._id)]);
  });

  await t.test('two decisions at once: only one succeeds', async () => {
    const request = (await list(`q=${raced.studentId}`)).body.items[0];
    const results = await Promise.all([decide(request.id, 'Approved'), decide(request.id, 'Rejected')]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
  });

  // Req 120
  await t.test('every Coordinator is told about each new request, with a link to it', async () => {
    const notice = await Notification.findOne({ userId: coordinator._id, link: `/mandatory-course-removals/${firstRemovalId}` }).lean();
    assert.equal(notice.message, 'Rania Fouad requested removing CSEN 401 from the mandatory courses of Student 1 (64-10001).');
    assert.equal(await Notification.countDocuments({ userId: coordinator._id }), await MandatoryCourseRemoval.countDocuments());
  });

  await t.test('requests and decisions are refused after the advising deadline day', async () => {
    const created = await send(advisor, student, second);
    assert.equal(created.status, 201);
    await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: new Date(Date.now() - 2 * day) } });
    assert.equal((await send(advisor, removedStudent, first)).status, 403);
    assert.equal((await send(advisor, student, second)).status, 409);
    assert.equal((await decide(created.body.removal.id, 'Approved')).status, 409);
  });
});
