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
import Notification from '../models/notification.js';
import Student from '../models/student.js';

// Req 108: an Advisor requests an exit exam. Req 109: the Coordinator approves or rejects it. Req 115: the student sees it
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
    assert.equal(body.options.latestRequest, null);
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
    assert.equal((await options(student)).body.options.latestRequest.status, 'Pending');
    assert.match((await send(student, notOffered)).body.message, /already has a pending/);
  });

  await t.test('two requests at once: only one succeeds', async () => {
    const student = await makeStudent();
    const results = await Promise.all([send(student, notOffered), send(student, notOffered)]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [201, 409]);
  });
  // Req 109
  const decide = (id, decision, actor = coordinator, responseNote = 'Checked against the offerings.') =>
    call('PATCH', `/api/exit-exam-requests/${id}/decision`, actor, { decision, responseNote });
  const requestFor = async (failed = notOffered) => {
    const student = await makeStudent([failed]);
    const { body } = await send(student, failed);
    return { student, id: body.request.id };
  };

  await t.test('only the Coordinator lists, opens and decides requests, with a note', async () => {
    const { id } = await requestFor();
    assert.equal((await call('GET', '/api/exit-exam-requests', advisor)).status, 403);
    assert.equal((await call('GET', `/api/exit-exam-requests/${id}`, advisor)).status, 403);
    assert.equal((await decide(id, 'Approved', advisor)).status, 403);
    assert.equal((await decide(id, 'Approved', coordinator, '   ')).status, 400);
    assert.equal((await decide(id, 'Maybe')).status, 400);
    assert.equal((await call('GET', `/api/exit-exam-requests/${new mongoose.Types.ObjectId()}`, coordinator)).status, 404);
  });

  await t.test('the list is paged, searchable by student ID and filterable by status', async () => {
    const { student } = await requestFor();
    const all = await call('GET', '/api/exit-exam-requests', coordinator);
    assert.equal(all.status, 200);
    assert.deepEqual(Object.keys(all.body).sort(), ['items', 'page', 'pageSize', 'total']);
    const found = await call('GET', `/api/exit-exam-requests?q=${student.studentId}`, coordinator);
    assert.deepEqual(found.body.items.map(({ student: { studentId } }) => studentId), [student.studentId]);
    const approved = await call('GET', '/api/exit-exam-requests?status=Approved', coordinator);
    assert.ok(approved.body.items.every(({ status }) => status === 'Approved'));
  });

  await t.test('approval records the decision, tells the student, and blocks another request', async () => {
    const { student, id } = await requestFor();
    const { status, body } = await decide(id, 'Approved');
    assert.equal(status, 200);
    assert.equal(body.request.status, 'Approved');
    assert.equal(body.request.responseNote, 'Checked against the offerings.');
    assert.equal(body.request.decidedBy, 'Coordinator');
    assert.ok(body.request.decidedAt);
    assert.ok(await Notification.exists({ userId: student._id, message: /exit-exam request for CSEN 501 was approved/ }));
    assert.equal((await options(student)).body.options.latestRequest.status, 'Approved');
    assert.match((await send(student, notOffered)).body.message, /approved exit exam/);
  });

  await t.test('rejection keeps the note and lets the Advisor send a new request', async () => {
    const { student, id } = await requestFor();
    const { body } = await decide(id, 'Rejected', coordinator, 'Place it in the Summer term.');
    assert.equal(body.request.status, 'Rejected');
    assert.ok(await Notification.exists({ userId: student._id, message: /was rejected/ }));
    const latest = (await options(student)).body.options.latestRequest;
    assert.equal(latest.responseNote, 'Place it in the Summer term.');
    assert.equal((await send(student, notOffered)).status, 201);
  });

  await t.test('a decided request cannot be decided again', async () => {
    const { id } = await requestFor();
    assert.equal((await decide(id, 'Rejected')).status, 200);
    assert.match((await decide(id, 'Approved')).body.message, /already been decided/);
  });

  await t.test('approval checks the rule again: a course offered since the request cannot be approved', async () => {
    const later = await makeCourse('CSEN 506');
    const { id } = await requestFor(later);
    await offer(later, nextSpring);
    const refused = await decide(id, 'Approved');
    assert.equal(refused.status, 409);
    assert.match(refused.body.message, /Cannot approve: CSEN 506 is offered in Spring/);
    assert.equal((await decide(id, 'Rejected')).status, 200);
  });

  await t.test('two decisions at once: only one succeeds', async () => {
    const { id } = await requestFor();
    const results = await Promise.all([decide(id, 'Approved'), decide(id, 'Rejected')]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
  });
  // Req 115
  await t.test('an advising student sees only their own requests, with the status and the Coordinator note', async () => {
    const { student, id } = await requestFor();
    await requestFor(); // someone else's request
    await decide(id, 'Rejected', coordinator, 'Place it in the Summer term.');
    const mine = await call('GET', '/api/exit-exam-requests/me', student);
    assert.equal(mine.status, 200);
    assert.deepEqual(mine.body.items.map(({ id: itemId }) => itemId), [id]);
    assert.equal(mine.body.items[0].status, 'Rejected');
    assert.equal(mine.body.items[0].responseNote, 'Place it in the Summer term.');
    assert.equal(mine.body.items[0].decidedBy, 'Coordinator');
  });

  await t.test('only advising students use /me', async () => {
    const normal = await makeStudent([], { studentType: 'Normal' });
    assert.equal((await call('GET', '/api/exit-exam-requests/me', normal)).status, 403);
    assert.equal((await call('GET', '/api/exit-exam-requests/me', advisor)).status, 403);
    assert.equal((await call('GET', '/api/exit-exam-requests/me', coordinator)).status, 403);
    assert.equal((await call('GET', '/api/exit-exam-requests/me')).status, 401);
  });
  // Req 120
  await t.test('every active Coordinator is told about each new request, with a link to it', async () => {
    const inactive = await Coordinator.create({ fullName: 'Inactive', email: 'inactive-coordinator@guc.edu.eg', passwordHash, isActive: false });
    const { student, id } = await requestFor();
    const notice = await Notification.findOne({ userId: coordinator._id, link: `/exit-exam-requests/${id}` }).lean();
    assert.equal(notice.message, `Assigned requested an exit exam in CSEN 501 for ${student.fullName} (${student.studentId}).`);
    assert.equal(await Notification.countDocuments({ userId: inactive._id }), 0);
    assert.equal(await Notification.countDocuments({ userId: coordinator._id }), await ExitExamRequest.countDocuments());
  });
  // Req 117
  await t.test('the student is told about the decision with the note and a link to their requests', async () => {
    const { student, id } = await requestFor();
    await decide(id, 'Rejected', coordinator, 'Place it in the Summer term.');
    const notices = await Notification.find({ userId: student._id }).lean();
    assert.equal(notices.length, 1);
    assert.equal(notices[0].link, '/my-exit-exam-requests');
    assert.equal(notices[0].message, 'Your exit-exam request for CSEN 501 was rejected. Your advisor will place the course in a term instead. Note: Place it in the Summer term.');
  });
});
