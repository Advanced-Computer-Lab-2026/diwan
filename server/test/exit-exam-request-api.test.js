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
import ExitExamRequest from '../models/exit-exam-request.js';
import Instructor from '../models/instructor.js';
import Student from '../models/student.js';

// Req 108: an Advisor requests an exit exam
test('exit-exam request API', async (t) => {
  // 1. Start the app on a throwaway in-memory database
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('exit_exam_request_test'));
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));
  const base = `http://127.0.0.1:${server.address().port}`;

  // Calls the API as a given user (a signed login cookie), like the browser does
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

  // 2. Sample data: users, terms, courses
  await ExitExamRequest.init();
  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({ fullName: 'Assigned', email: 'assigned@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const otherAdvisor = await Advisor.create({ fullName: 'Other', email: 'other@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const removedAdvisor = await Advisor.create({ fullName: 'Removed', email: 'removed@guc.edu.eg', passwordHash, inAdvisingSystem: false });

  const day = 86400000;
  const makeTerm = (season, academicYear, startsInDays) => AcademicTerm.create({
    season, academicYear,
    termStart: new Date(Date.now() + startsInDays * day), termEnd: new Date(Date.now() + (startsInDays + 120) * day),
    teachingStart: new Date(Date.now() + startsInDays * day), teachingEnd: new Date(Date.now() + (startsInDays + 100) * day),
    advisingDeadline: new Date(Date.now() + (startsInDays - 5) * day), swapDeadline: new Date(Date.now() + (startsInDays + 10) * day),
    createdBy: admin._id,
  });
  const currentWinter = await makeTerm('Winter', '2026/2027', -30); // already started: not a "next" term
  const nextSpring = await makeTerm('Spring', '2026/2027', 90);

  const instructor = await Instructor.create({ fullName: 'Dr. Test', email: 'instructor@guc.edu.eg' });
  const makeCourse = (code) => Course.create({
    code, name: `Course ${code}`, creditHours: 4, type: 'core', studyPlan: [{ major: 'CS', semester: 4 }], offeringSeasons: ['Winter', 'Summer'], createdBy: admin._id,
  });
  const offer = (course, term, isPublished = true) => CourseOffering.create({
    courseId: course._id, termId: term._id, instructorIds: [instructor._id], eligibleGroups: [{ major: 'CS', semester: 4 }], isPublished, createdBy: admin._id,
  });
  const notOffered = await makeCourse('CSEN 501');
  const offeredNextSpring = await makeCourse('CSEN 502');
  const offeredOnlyNow = await makeCourse('CSEN 503');
  const draftOnly = await makeCourse('CSEN 504');
  const passed = await makeCourse('CSEN 505');
  await offer(offeredNextSpring, nextSpring);
  await offer(offeredOnlyNow, currentWinter);
  await offer(draftOnly, nextSpring, false);

  let n = 0;
  const makeStudent = async (failedCourses = [notOffered], extra = {}) => {
    n += 1;
    const student = await Student.create({
      fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`, passwordHash,
      studentId: `58-${10000 + n}`, studentType: 'Advising', major: 'CS', currentSemester: 8, gpa: 2, advisorId: advisor._id, ...extra,
    });
    await AcademicRecord.create({ studentId: student._id, courseId: passed._id, academicYear: '2024/2025', season: 'Winter', result: 'passed', grade: '2.0' });
    for (const course of failedCourses) {
      await AcademicRecord.create({ studentId: student._id, courseId: course._id, academicYear: '2024/2025', season: 'Spring', result: 'failed', grade: '5.0' });
    }
    return student;
  };
  const options = (student, actor = advisor) => call('GET', `/api/exit-exam-requests/options/${student.studentId}`, actor);
  const send = (student, course, actor = advisor, reason = 'Not offered in any term before graduation.') =>
    call('POST', '/api/exit-exam-requests', actor, { studentId: student.studentId, courseId: String(course._id), reason });

  // 3. The checks
  await t.test('only the assigned advisor in the advising system can request', async () => {
    const student = await makeStudent();
    assert.equal((await call('GET', `/api/exit-exam-requests/options/${student.studentId}`)).status, 401);
    assert.equal((await options(student, coordinator)).status, 403);
    assert.equal((await options(student, student)).status, 403);
    assert.equal((await options(student, otherAdvisor)).status, 403);
    assert.equal((await send(student, notOffered, otherAdvisor)).status, 403);
    const removedOwn = await makeStudent([notOffered], { advisorId: removedAdvisor._id });
    assert.equal((await send(removedOwn, notOffered, removedAdvisor)).status, 403);
  });

  await t.test('the form shows the one remaining failed course', async () => {
    const student = await makeStudent();
    const { status, body } = await options(student);
    assert.equal(status, 200);
    assert.equal(body.options.course.code, 'CSEN 501');
    assert.equal(body.options.blockingReason, null);
    assert.equal(body.options.pendingRequest, null);
  });

  await t.test('a student with no failed course or two failed courses cannot get one', async () => {
    const none = await makeStudent([]);
    const noneOptions = (await options(none)).body.options;
    assert.equal(noneOptions.course, null);
    assert.match(noneOptions.blockingReason, /exactly one remaining failed course/);
    const two = await makeStudent([notOffered, draftOnly]);
    assert.equal((await send(two, notOffered)).status, 409);
  });

  await t.test('a course offered in the next Winter, Spring or Summer can be repeated, so it is refused', async () => {
    const student = await makeStudent([offeredNextSpring]);
    assert.match((await options(student)).body.options.blockingReason, /offered in Spring 2026\/2027/);
    const sent = await send(student, offeredNextSpring);
    assert.equal(sent.status, 409);
    assert.match(sent.body.message, /can be repeated/);
  });

  await t.test('offerings in a term that already started, or not published, do not count', async () => {
    assert.equal((await send(await makeStudent([offeredOnlyNow]), offeredOnlyNow)).status, 201);
    assert.equal((await send(await makeStudent([draftOnly]), draftOnly)).status, 201);
  });

  await t.test('a valid request is created as Pending with the reason', async () => {
    const student = await makeStudent();
    const { status, body } = await send(student, notOffered, advisor, '  Not offered before graduation.  ');
    assert.equal(status, 201);
    assert.equal(body.request.status, 'Pending');
    assert.equal(body.request.course.code, 'CSEN 501');
    assert.equal(body.request.reason, 'Not offered before graduation.');
    assert.equal(body.request.requestedBy, 'Assigned');
  });

  await t.test('the reason is required and the course must match', async () => {
    const student = await makeStudent();
    assert.equal((await send(student, notOffered, advisor, '')).status, 400);
    assert.equal((await send(student, notOffered, advisor, 'too short')).status, 400);
    assert.match((await send(student, passed)).body.message, /changed/);
  });

  await t.test('one pending request per student', async () => {
    const student = await makeStudent();
    assert.equal((await send(student, notOffered)).status, 201);
    assert.equal((await options(student)).body.options.pendingRequest.status, 'Pending');
    assert.match((await send(student, notOffered)).body.message, /already has a pending/);
  });

  await t.test('two requests at once: only one succeeds', async () => {
    const student = await makeStudent();
    const results = await Promise.all([send(student, notOffered), send(student, notOffered)]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [201, 409]);
  });
});
