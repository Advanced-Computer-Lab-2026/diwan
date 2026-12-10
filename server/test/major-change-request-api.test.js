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
import MajorChangeRequest from '../models/major-change-request.js';
import Notification from '../models/notification.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';

// Sprint 3 major switching: students ask to switch between CS and DMET (or declare one), Coordinators decide
test('major-change request API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('major_change_request_test'));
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
  const getMine = (actor) => call('GET', '/api/major-change-requests/me', actor);
  const send = (actor, body) => call('POST', '/api/major-change-requests/me', actor, body);
  const withdraw = (actor, id) => call('PATCH', `/api/major-change-requests/me/${id}/withdraw`, actor);
  const decide = (actor, id, body) => call('PATCH', `/api/major-change-requests/${id}/decision`, actor, body);
  const reason = 'I enjoy media engineering more than computer science.';

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const otherCoordinator = await Coordinator.create({ fullName: 'Second Coordinator', email: 'coordinator2@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({ fullName: 'Advisor', email: 'advisor@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  let next = 0;
  const makeStudent = (extra) => {
    next += 1;
    return Student.create({
      fullName: `Student ${next}`, email: `student${next}@student.guc.edu.eg`, passwordHash,
      studentId: `64-${10000 + next}`, studentType: 'Normal', major: 'CS', currentSemester: 4, gpa: 2, ...extra,
    });
  };

  const course = (code, creditHours, studyPlan) => Course.create({
    code, name: `${code} name`, creditHours, type: 'core', studyPlan, offeringSeasons: ['Winter'], createdBy: admin._id,
  });
  // Semesters 1-4 are shared in the real curriculum; the plans split from semester 5
  const shared = await course('MATH 101', 6, [{ major: 'CS', semester: 1 }, { major: 'DMET', semester: 1 }]);
  await course('CSEN 501', 4, [{ major: 'CS', semester: 5 }]);
  await course('DMET 501', 6, [{ major: 'DMET', semester: 5 }]);
  const csOnlyEarly = await course('CSEN 301', 4, [{ major: 'CS', semester: 3 }]);

  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const term = await AcademicTerm.create({
    season: 'Winter', academicYear: '2026/2027', createdBy: admin._id,
    termStart: new Date(now - 30 * day), termEnd: new Date(now + 60 * day),
    teachingStart: new Date(now - 20 * day), teachingEnd: new Date(now + 50 * day),
    advisingDeadline: new Date(now + 10 * day), swapDeadline: new Date(now + 10 * day),
  });

  await t.test('logged-out users, inactive students and the wrong roles are refused', async () => {
    const student = await makeStudent();
    const inactive = await makeStudent({ isActive: false });
    assert.equal((await getMine(null)).status, 401);
    assert.equal((await getMine(inactive)).status, 401);
    for (const actor of [admin, coordinator, advisor]) {
      assert.equal((await getMine(actor)).status, 403);
      assert.equal((await send(actor, { toMajor: 'DMET', reason })).status, 403);
    }
    for (const actor of [admin, advisor, student]) {
      assert.equal((await call('GET', '/api/major-change-requests', actor)).status, 403);
      assert.equal((await decide(actor, String(new mongoose.Types.ObjectId()), { decision: 'Approved' })).status, 403);
    }
  });

  await t.test('a student sees what they keep, lose and need in the other major', async () => {
    // No academic record: the CS plan below semester 4 counts as passed (MATH 101, CSEN 301)
    const student = await makeStudent();
    const { status, body } = await getMine(student);
    assert.equal(status, 200);
    assert.deepEqual(body.options.student, { studentId: student.studentId, fullName: student.fullName, studentType: 'Normal', major: 'CS', currentSemester: 4 });
    assert.equal(body.options.hasScheduleThisTerm, false);
    assert.equal(body.options.targets.length, 1);
    const [target] = body.options.targets;
    assert.equal(target.major, 'DMET');
    assert.equal(target.blocker, null);
    assert.deepEqual(target.comparison.kept.map(({ code }) => code), ['MATH 101']);
    assert.deepEqual(target.comparison.lost.map(({ code }) => code), ['CSEN 301']);
    assert.deepEqual(target.comparison.added.map(({ code }) => code), ['DMET 501']);
    assert.deepEqual(target.comparison.dropped.map(({ code }) => code), ['CSEN 501']);
    assert.deepEqual(target.comparison.remainingHours, { current: 4, target: 6 });
    assert.deepEqual(body.items, []);
  });

  await t.test('the academic record decides what was passed when there is one', async () => {
    const student = await makeStudent({ studentType: 'Advising', advisingReasons: ['failedCourses'] });
    await AcademicRecord.create([
      { studentId: student._id, courseId: shared._id, academicYear: '2025/2026', season: 'Winter', result: 'passed', grade: '2.0' },
      { studentId: student._id, courseId: csOnlyEarly._id, academicYear: '2025/2026', season: 'Winter', result: 'failed', grade: '5.0' },
    ]);
    const [target] = (await getMine(student)).body.options.targets;
    assert.deepEqual(target.comparison.lost, []);
    assert.deepEqual(target.comparison.dropped.map(({ code }) => code), ['CSEN 301', 'CSEN 501']);
  });

  await t.test('an undeclared student can declare either major', async () => {
    const student = await makeStudent({ major: null, studentType: 'Advising', advisingReasons: ['undeclaredMajor'], currentSemester: 3 });
    const { body } = await getMine(student);
    assert.deepEqual(body.options.targets.map(({ major, blocker }) => [major, blocker]), [['CS', null], ['DMET', null]]);
    assert.equal(body.options.targets[0].comparison.remainingHours.current, null);
  });

  await t.test('switching after semester 6 is refused, declaring is not', async () => {
    const late = await makeStudent({ currentSemester: 7 });
    assert.match((await getMine(late)).body.options.targets[0].blocker, /only possible up to semester 6/);
    const refused = await send(late, { toMajor: 'DMET', reason });
    assert.equal(refused.status, 409);
    assert.match(refused.body.message, /up to semester 6\. You are in semester 7/);
    const undeclared = await makeStudent({ major: null, currentSemester: 9, studentType: 'Advising', advisingReasons: ['undeclaredMajor'] });
    assert.equal((await send(undeclared, { toMajor: 'CS', reason })).status, 201);
  });

  await t.test('invalid input and the current major are refused', async () => {
    const student = await makeStudent();
    assert.equal((await send(student, { toMajor: 'MATH', reason })).status, 400);
    assert.equal((await send(student, { toMajor: 'DMET', reason: 'short' })).status, 400);
    assert.equal((await send(student, { toMajor: 'DMET' })).status, 400);
    const same = await send(student, { toMajor: 'CS', reason });
    assert.equal(same.status, 409);
    assert.equal(same.body.message, 'You are already in CS.');
    assert.equal(await MajorChangeRequest.countDocuments({ studentId: student._id }), 0);
  });

  await t.test('sending a request tells every coordinator and ignores identity in the body', async () => {
    const student = await makeStudent();
    const other = await makeStudent();
    const before = await Notification.countDocuments({ userId: { $in: [coordinator._id, otherCoordinator._id] } });
    const { status, body } = await send(student, { toMajor: 'DMET', reason, studentId: other.studentId, status: 'Approved' });
    assert.equal(status, 201);
    assert.equal(body.request.student.studentId, student.studentId);
    assert.equal(body.request.fromMajor, 'CS');
    assert.equal(body.request.toMajor, 'DMET');
    assert.equal(body.request.status, 'Pending');
    assert.equal(await Notification.countDocuments({ userId: { $in: [coordinator._id, otherCoordinator._id] } }), before + 2);
    const notice = await Notification.findOne({ userId: coordinator._id }).sort({ createdAt: -1 }).lean();
    assert.equal(notice.message, `${student.fullName} (${student.studentId}) asked to switch from CS to DMET.`);
    assert.equal(notice.link, `/major-change-requests/${body.request.id}`);
    assert.equal(await MajorChangeRequest.countDocuments({ studentId: other._id }), 0);
  });

  await t.test('two requests at once: only one is created', async () => {
    const student = await makeStudent();
    const results = await Promise.all([send(student, { toMajor: 'DMET', reason }), send(student, { toMajor: 'DMET', reason })]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [201, 409]);
    assert.equal(await MajorChangeRequest.countDocuments({ studentId: student._id }), 1);
    assert.equal(results.find(({ status }) => status === 409).body.message, 'You already have a pending major-change request');
  });

  await t.test('only the owner can withdraw, and only while pending', async () => {
    const student = await makeStudent();
    const stranger = await makeStudent();
    const { body } = await send(student, { toMajor: 'DMET', reason });
    assert.equal((await withdraw(stranger, body.request.id)).status, 409);
    const withdrawn = await withdraw(student, body.request.id);
    assert.equal(withdrawn.status, 200);
    assert.equal(withdrawn.body.request.status, 'Withdrawn');
    assert.equal((await withdraw(student, body.request.id)).status, 409);
    assert.equal((await decide(coordinator, body.request.id, { decision: 'Approved' })).status, 409);
    // A withdrawn request frees the slot for a new one
    assert.equal((await send(student, { toMajor: 'DMET', reason })).status, 201);
    assert.deepEqual((await getMine(student)).body.items.map(({ status }) => status), ['Pending', 'Withdrawn']);
  });

  await t.test('approving a switch makes a normal student an advising transfer student', async () => {
    const student = await makeStudent();
    const { body } = await send(student, { toMajor: 'DMET', reason });
    const detail = await call('GET', `/api/major-change-requests/${body.request.id}`, coordinator);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.approvalBlocker, null);
    assert.deepEqual(detail.body.comparison.added.map(({ code }) => code), ['DMET 501']);

    const approved = await decide(coordinator, body.request.id, { decision: 'Approved', responseNote: 'Welcome to DMET.' });
    assert.equal(approved.status, 200);
    assert.equal(approved.body.request.status, 'Approved');
    assert.equal(approved.body.request.decidedBy, 'Coordinator');
    const updated = await Student.findById(student._id).lean();
    assert.equal(updated.major, 'DMET');
    assert.equal(updated.studentType, 'Advising');
    assert.deepEqual(updated.advisingReasons, ['transfer']);
    assert.equal(updated.advisorId, null);
    const notice = await Notification.findOne({ userId: student._id }).lean();
    assert.match(notice.message, /^Your request to switch from CS to DMET was approved\. Your major is now DMET\. You are now an advising student/);
    assert.match(notice.message, /Note: Welcome to DMET\.$/);
    assert.equal(notice.link, '/my-major-change-requests');
    // A decided request cannot be decided or withdrawn again
    assert.equal((await decide(coordinator, body.request.id, { decision: 'Rejected' })).status, 409);
    assert.equal((await withdraw(student, body.request.id)).status, 409);
  });

  await t.test('declaring a major removes only the undeclared reason', async () => {
    const student = await makeStudent({ major: null, studentType: 'Advising', advisingReasons: ['undeclaredMajor', 'failedCourses'], currentSemester: 3 });
    const { body } = await send(student, { toMajor: 'CS', reason });
    assert.equal(body.request.fromMajor, null);
    assert.equal((await decide(coordinator, body.request.id, { decision: 'Approved' })).status, 200);
    const updated = await Student.findById(student._id).lean();
    assert.equal(updated.major, 'CS');
    assert.equal(updated.studentType, 'Advising');
    assert.deepEqual(updated.advisingReasons, ['failedCourses']);
  });

  await t.test('a withdrawal racing with approval leaves the request and student in agreement', async () => {
    const student = await makeStudent();
    const submitted = await send(student, { toMajor: 'DMET', reason });
    assert.equal(submitted.status, 201);
    const requestId = submitted.body.request.id;
    const [withdrawal, approval] = await Promise.all([
      withdraw(student, requestId),
      decide(coordinator, requestId, { decision: 'Approved' }),
    ]);
    assert.deepEqual([withdrawal.status, approval.status].sort(), [200, 409]);

    const approved = approval.status === 200;
    const request = await MajorChangeRequest.findById(requestId).lean();
    const updated = await Student.findById(student._id).lean();
    assert.equal(request.status, approved ? 'Approved' : 'Withdrawn');
    assert.equal(updated.major, approved ? 'DMET' : 'CS');
    assert.equal(updated.studentType, approved ? 'Advising' : 'Normal');
    assert.equal(updated.advisingReasons.includes('transfer'), approved);
  });

  await t.test('a student with a schedule this term cannot be approved yet, but can be rejected', async () => {
    const student = await makeStudent();
    const { body } = await send(student, { toMajor: 'DMET', reason });
    await StudentSchedule.create({ studentId: student._id, termId: term._id });
    assert.equal((await getMine(student)).body.options.hasScheduleThisTerm, true);
    const detail = await call('GET', `/api/major-change-requests/${body.request.id}`, coordinator);
    assert.match(detail.body.approvalBlocker, /already has a schedule this term/);
    const refused = await decide(coordinator, body.request.id, { decision: 'Approved' });
    assert.equal(refused.status, 409);
    assert.match(refused.body.message, /^Cannot approve: .*after the term ends/);
    assert.equal((await MajorChangeRequest.findById(body.request.id).lean()).status, 'Pending');
    assert.equal((await Student.findById(student._id).lean()).major, 'CS');

    const rejected = await decide(coordinator, body.request.id, { decision: 'Rejected', responseNote: 'Ask again next term.' });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.body.request.status, 'Rejected');
    const notice = await Notification.findOne({ userId: student._id }).lean();
    assert.equal(notice.message, 'Your request to switch from CS to DMET was rejected. Your major stays CS. Note: Ask again next term.');
  });

  await t.test('approval is refused when the major changed after the request', async () => {
    const student = await makeStudent();
    const { body } = await send(student, { toMajor: 'DMET', reason });
    await Student.updateOne({ _id: student._id }, { $set: { major: 'DMET' } });
    const refused = await decide(coordinator, body.request.id, { decision: 'Approved' });
    assert.equal(refused.status, 409);
    assert.match(refused.body.message, /major changed/);
    assert.equal((await MajorChangeRequest.findById(body.request.id).lean()).status, 'Pending');
  });

  await t.test('two decisions at once: only one succeeds and the student changes once', async () => {
    const student = await makeStudent();
    const { body } = await send(student, { toMajor: 'DMET', reason });
    const results = await Promise.all([
      decide(coordinator, body.request.id, { decision: 'Approved' }),
      decide(otherCoordinator, body.request.id, { decision: 'Rejected' }),
      decide(coordinator, body.request.id, { decision: 'Approved' }),
    ]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409, 409]);
    const winner = results.find(({ status }) => status === 200).body.request.status;
    const updated = await Student.findById(student._id).lean();
    assert.equal(updated.major, winner === 'Approved' ? 'DMET' : 'CS');
    assert.equal(await Notification.countDocuments({ userId: student._id }), 1);
  });

  await t.test('coordinators list requests with search, status filter and pages', async () => {
    const all = await call('GET', '/api/major-change-requests', coordinator);
    assert.equal(all.status, 200);
    assert.equal(all.body.pageSize, 25);
    assert.equal(all.body.total, await MajorChangeRequest.countDocuments());
    assert.ok(all.body.items.every((item, index, items) => index === 0 || items[index - 1].createdAt >= item.createdAt));
    const pending = await call('GET', '/api/major-change-requests?status=Pending', coordinator);
    assert.ok(pending.body.items.length > 0 && pending.body.items.every(({ status }) => status === 'Pending'));
    const one = all.body.items[0].student;
    const searched = await call('GET', `/api/major-change-requests?q=${encodeURIComponent(one.studentId)}`, coordinator);
    assert.ok(searched.body.items.every(({ student }) => student.studentId === one.studentId));
    assert.equal((await call('GET', '/api/major-change-requests?status=Maybe', coordinator)).status, 400);
    assert.equal((await call('GET', `/api/major-change-requests/${new mongoose.Types.ObjectId()}`, coordinator)).status, 404);
    assert.equal((await call('GET', '/api/major-change-requests/not-an-id', coordinator)).status, 400);
  });
});
