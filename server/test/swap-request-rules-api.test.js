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
import Slot from '../models/slot.js';
import ScheduleTemplate from '../models/schedule-template.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import SwapRequest from '../models/swap-request.js';

// Req 35-39: every validation, race and rollback rule of whole-schedule swaps
test('swap request rules API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('swap_request_rules_test'));
  const { default: app } = await import('../app.js');
  // The one-open-request rule relies on a unique index: wait until it is built before sending requests at once
  await SwapRequest.init();
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, actor, body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(actor && { Cookie: `token=${jwt.sign({ id: String(actor._id) }, process.env.JWT_SECRET)}` }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  };

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  let n = 0;
  const makeStudent = (extra = {}) => {
    n += 1;
    return Student.create({
      fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`, passwordHash,
      studentId: `64-${20000 + n}`, studentType: 'Normal', major: 'CS', currentSemester: 5, ...extra,
    });
  };

  const day = 86400000;
  const makeTerm = (season, start) => AcademicTerm.create({
    season, academicYear: '2026/2027', termStart: new Date(start), termEnd: new Date(start + 120 * day),
    teachingStart: new Date(start), teachingEnd: new Date(start + 100 * day),
    advisingDeadline: new Date(start + 10 * day), swapDeadline: new Date(start + 20 * day), createdBy: admin._id,
  });
  const term = await makeTerm('Winter', Date.now() - day);
  const nextTerm = await makeTerm('Spring', Date.now() + 200 * day);

  const instructor = await Instructor.create({ fullName: 'Dr. Test', email: 'instructor@guc.edu.eg' });
  const course = (code) => Course.create({
    code, name: `Course ${code}`, creditHours: 4, type: 'core',
    studyPlan: [{ major: 'CS', semester: 5 }], offeringSeasons: ['Winter'], createdBy: admin._id,
  });
  const [csen, math, dmet] = await Promise.all([course('CSEN 501'), course('MATH 501'), course('DMET 501')]);
  const offering = (courseDoc, termDoc = term) => CourseOffering.create({
    courseId: courseDoc._id, termId: termDoc._id, instructorIds: [instructor._id],
    eligibleGroups: [{ major: 'CS', semester: 5 }], isPublished: true, createdBy: admin._id,
  });
  const [csenOffering, mathOffering, dmetOffering, nextCsen, nextMath] = await Promise.all([
    offering(csen), offering(math), offering(dmet), offering(csen, nextTerm), offering(math, nextTerm),
  ]);
  const slot = (offeringDoc, type, groupNumber, dayName = 'Saturday') => Slot.create({
    offeringId: offeringDoc._id, type, groupNumber, lectureGroup: type === 'Lecture' ? null : 1,
    sessions: [{ day: dayName, startTime: '08:30', endTime: '10:00', room: 'C7.01' }], maxCapacity: 50,
  });
  const csenLecture = await slot(csenOffering, 'Lecture', 1);
  const mathLecture = await slot(mathOffering, 'Lecture', 1, 'Sunday');
  const dmetLecture = await slot(dmetOffering, 'Lecture', 1, 'Monday');
  const tutorials = [];
  for (const number of [1, 2, 3, 4, 5, 6]) tutorials.push(await slot(csenOffering, 'Tutorial', number, 'Tuesday'));
  const nextSlots = [await slot(nextCsen, 'Lecture', 1), await slot(nextMath, 'Lecture', 1, 'Sunday')];

  const template = (tutorialGroup, slots, extra = {}) => ScheduleTemplate.create({
    termId: term._id, major: 'CS', semester: 5, lectureGroup: 1, tutorialGroup, slotIds: slots.map((s) => s._id), isPublished: true, createdBy: coordinator._id, ...extra,
  });
  const g1 = await template(1, [csenLecture, tutorials[0], mathLecture]);
  const g2 = await template(2, [csenLecture, tutorials[1], mathLecture]);
  const g3 = await template(3, [csenLecture, tutorials[2], mathLecture]);
  const g4 = await template(4, [csenLecture, tutorials[3], mathLecture]);
  const extraCourse = await template(5, [csenLecture, tutorials[4], mathLecture, dmetLecture]);
  const unpublished = await template(6, [csenLecture, tutorials[5], mathLecture], { isPublished: false });
  const otherTerm = await template(1, nextSlots, { termId: nextTerm._id });

  const assign = async (group, status = 'Processed') => {
    const student = await makeStudent();
    await StudentSchedule.create({ studentId: student._id, termId: group.termId, templateId: group._id, slotIds: group.slotIds, status });
    return student;
  };
  const id = (doc) => String(doc._id);
  const open = (student, group, desired, extra = {}) => SwapRequest.create({
    studentId: student._id, termId: group.termId, currentTemplateId: group._id, desiredTemplateIds: desired.map((d) => d._id), ...extra,
  });
  const scheduleOf = async (student) => StudentSchedule.findOne({ studentId: student._id }).lean();

  await t.test('eligible groups report the swap deadline and whether it is still open', async () => {
    const student = await assign(g1);
    const { body } = await call('GET', '/api/swaps/eligible-groups', student);
    assert.equal(body.swapOpen, true);
    assert.equal(new Date(body.swapDeadline).getTime(), term.swapDeadline.getTime());
    assert.deepEqual(body.groups.map((group) => group.tutorialGroup), [2, 3, 4]);
  });

  await t.test('submitting validates the desired groups', async () => {
    const student = await assign(g1);
    const cases = [
      [undefined, 400],
      [{}, 400],
      [{ desiredTemplateIds: 'nope' }, 400],
      [{ desiredTemplateIds: ['not-an-id'] }, 400],
      [{ desiredTemplateIds: [id(g2), id(g2)] }, 400],
      [{ desiredTemplateIds: ['c'.repeat(24)] }, 400],
      [{ desiredTemplateIds: [id(unpublished)] }, 400],
      [{ desiredTemplateIds: [id(otherTerm)] }, 400],
      [{ desiredTemplateIds: [id(extraCourse)] }, 400],
      [{ desiredTemplateIds: [id(g2), id(extraCourse)] }, 400],
      [{ desiredTemplateIds: [id(g1)] }, 400],
    ];
    for (const [body, status] of cases) {
      assert.equal((await call('POST', '/api/swaps/me', student, body)).status, status, JSON.stringify(body));
    }
    assert.equal(await SwapRequest.countDocuments({ studentId: student._id }), 0);
  });

  await t.test('the server ignores identity, group and status fields from the client', async () => {
    const student = await assign(g1);
    const other = await makeStudent();
    const { status, body } = await call('POST', '/api/swaps/me', student, {
      desiredTemplateIds: [id(g2)], studentId: id(other), currentTemplateId: id(g3), status: 'Completed', termId: id(nextTerm),
    });
    assert.equal(status, 201);
    const saved = await SwapRequest.findById(body.swapRequest.id).lean();
    assert.equal(String(saved.studentId), id(student));
    assert.equal(String(saved.currentTemplateId), id(g1));
    assert.equal(String(saved.termId), id(term));
    assert.equal(saved.status, 'Open');
    await SwapRequest.deleteOne({ _id: saved._id });
  });

  await t.test('only a student with a processed group schedule can submit', async () => {
    const draft = await assign(g1, 'Draft');
    const review = await assign(g1, 'Ready for Student Review');
    const none = await makeStudent();
    for (const student of [draft, review, none]) {
      const result = await call('POST', '/api/swaps/me', student, { desiredTemplateIds: [id(g2)] });
      assert.equal(result.status, 409);
      assert.match(result.body.message, /processed group schedule/);
    }
    assert.deepEqual((await call('GET', '/api/swaps/open', none)).body.items, []);
    assert.deepEqual((await call('GET', '/api/swaps/me', none)).body.items, []);
  });

  await t.test('roles: logged out 401; advising students, advisors, coordinators and admins 403', async () => {
    const advising = await makeStudent({ studentType: 'Advising' });
    const target = '/api/swaps/' + 'd'.repeat(24) + '/complete';
    for (const [method, path] of [['GET', '/api/swaps/me'], ['GET', '/api/swaps/open'], ['PATCH', target], ['PATCH', `/api/swaps/me/${'d'.repeat(24)}/withdraw`]]) {
      assert.equal((await call(method, path)).status, 401);
      assert.equal((await call(method, path, advising)).status, 403);
      assert.equal((await call(method, path, coordinator)).status, 403);
      assert.equal((await call(method, path, admin)).status, 403);
    }
    assert.equal((await call('PATCH', '/api/swaps/bad-id/complete', advising)).status, 400);
    assert.equal((await call('PATCH', '/api/swaps/me/bad-id/withdraw', advising)).status, 400);
  });

  await t.test('open requests with a different course set or from another term are hidden and cannot be completed', async () => {
    const viewer = await assign(g2);
    const extraRequester = await assign(extraCourse);
    const extraRequest = await open(extraRequester, extraCourse, [g2]);
    const nextRequester = await assign(otherTerm);
    const nextRequest = await open(nextRequester, otherTerm, [g2]);
    assert.deepEqual((await call('GET', '/api/swaps/open', viewer)).body.items, []);

    const different = await call('PATCH', `/api/swaps/${extraRequest._id}/complete`, viewer);
    assert.equal(different.status, 409);
    assert.match(different.body.message, /exactly the same courses/);
    const wrongTerm = await call('PATCH', `/api/swaps/${nextRequest._id}/complete`, viewer);
    assert.equal(wrongTerm.status, 409);
    assert.match(wrongTerm.body.message, /current term/);
    await SwapRequest.updateMany({ _id: { $in: [extraRequest._id, nextRequest._id] } }, { $set: { status: 'Withdrawn' } });
  });

  await t.test('a completer whose own schedule is not processed is refused', async () => {
    const requester = await assign(g3);
    const request = await open(requester, g3, [g4]);
    const draft = await assign(g4, 'Draft');
    const result = await call('PATCH', `/api/swaps/${request._id}/complete`, draft);
    assert.equal(result.status, 409);
    assert.match(result.body.message, /processed group schedule/);
    assert.deepEqual((await call('GET', '/api/swaps/open', draft)).body.items, []);
    await SwapRequest.updateOne({ _id: request._id }, { $set: { status: 'Withdrawn' } });
  });

  await t.test('one student completing two requests at once moves only once', async () => {
    const completer = await assign(g2);
    const [a, b] = [await assign(g1), await assign(g1)];
    const [requestA, requestB] = [await open(a, g1, [g2]), await open(b, g1, [g2])];
    const results = await Promise.all([
      call('PATCH', `/api/swaps/${requestA._id}/complete`, completer),
      call('PATCH', `/api/swaps/${requestB._id}/complete`, completer),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    const statuses = (await SwapRequest.find({ _id: { $in: [requestA._id, requestB._id] } }).lean()).map((r) => r.status).sort();
    assert.deepEqual(statuses, ['Completed', 'Open']);
    const moved = [await scheduleOf(a), await scheduleOf(b)].filter((s) => String(s.templateId) === id(g2));
    assert.equal(moved.length, 1);
    assert.equal(String((await scheduleOf(completer)).templateId), id(g1));
    await SwapRequest.updateMany({ status: 'Open' }, { $set: { status: 'Withdrawn' } });
  });

  await t.test('withdrawing and completing at the same moment: exactly one wins', async () => {
    const requester = await assign(g3);
    const completer = await assign(g4);
    const request = await open(requester, g3, [g4]);
    const [withdrawn, completed] = await Promise.all([
      call('PATCH', `/api/swaps/me/${request._id}/withdraw`, requester),
      call('PATCH', `/api/swaps/${request._id}/complete`, completer),
    ]);
    assert.deepEqual([withdrawn.status, completed.status].sort(), [200, 409]);
    const saved = await SwapRequest.findById(request._id).lean();
    const swapped = String((await scheduleOf(requester)).templateId) === id(g4);
    assert.equal(saved.status, swapped ? 'Completed' : 'Withdrawn');
    assert.equal(String((await scheduleOf(completer)).templateId), swapped ? id(g3) : id(g4));
  });

  await t.test('a completer cannot withdraw the request they completed', async () => {
    const requester = await assign(g1);
    const completer = await assign(g2);
    const request = await open(requester, g1, [g2]);
    assert.equal((await call('PATCH', `/api/swaps/${request._id}/complete`, completer)).status, 200);
    assert.equal((await call('PATCH', `/api/swaps/me/${request._id}/withdraw`, completer)).status, 403);
    assert.equal((await call('PATCH', `/api/swaps/${request._id}/complete`, completer)).status, 409);
  });

  await t.test('if the second schedule cannot be moved, the first is restored and the request reopens', async () => {
    const requester = await assign(g3);
    const completer = await assign(g4);
    const request = await open(requester, g3, [g4]);
    const original = StudentSchedule.findOneAndUpdate;
    let calls = 0;
    StudentSchedule.findOneAndUpdate = function failSecondMove(...args) {
      calls += 1;
      return calls === 2 ? original.call(this, { _id: null }) : original.apply(this, args);
    };
    try {
      const result = await call('PATCH', `/api/swaps/${request._id}/complete`, completer);
      assert.equal(result.status, 409);
      assert.match(result.body.message, /other student's schedule changed/);
    } finally {
      StudentSchedule.findOneAndUpdate = original;
    }
    const saved = await SwapRequest.findById(request._id).lean();
    assert.equal(saved.status, 'Open');
    assert.equal(saved.completedBy, null);
    assert.equal(String((await scheduleOf(completer)).templateId), id(g4));
    assert.deepEqual((await scheduleOf(completer)).slotIds.map(String), g4.slotIds.map(String));
    assert.equal(String((await scheduleOf(requester)).templateId), id(g3));
    assert.equal(await StudentWorkflowEvent.countDocuments({ referenceId: String(request._id), state: 'Completed' }), 0);

    // With nothing in the way, the same request now completes
    assert.equal((await call('PATCH', `/api/swaps/${request._id}/complete`, completer)).status, 200);
  });

  await t.test('if the first schedule cannot be moved, nothing changes and the request reopens', async () => {
    const requester = await assign(g1);
    const completer = await assign(g2);
    const request = await open(requester, g1, [g2]);
    const original = StudentSchedule.findOneAndUpdate;
    StudentSchedule.findOneAndUpdate = function failFirstMove() { return original.call(this, { _id: null }); };
    try {
      const result = await call('PATCH', `/api/swaps/${request._id}/complete`, completer);
      assert.equal(result.status, 409);
      assert.match(result.body.message, /Your schedule changed/);
    } finally {
      StudentSchedule.findOneAndUpdate = original;
    }
    assert.equal((await SwapRequest.findById(request._id).lean()).status, 'Open');
    assert.equal(String((await scheduleOf(completer)).templateId), id(g2));
    assert.equal(String((await scheduleOf(requester)).templateId), id(g1));
    await SwapRequest.updateOne({ _id: request._id }, { $set: { status: 'Withdrawn' } });
  });

  await t.test('my requests list newest first and the workflow events follow every step', async () => {
    const student = await assign(g1);
    const first = await call('POST', '/api/swaps/me', student, { desiredTemplateIds: [id(g2)] });
    await call('PATCH', `/api/swaps/me/${first.body.swapRequest.id}/withdraw`, student);
    const second = await call('POST', '/api/swaps/me', student, { desiredTemplateIds: [id(g3), id(g4)] });
    const { body } = await call('GET', '/api/swaps/me', student);
    assert.deepEqual(body.items.map((item) => item.status), ['Open', 'Withdrawn']);
    assert.deepEqual(body.items[0].desiredGroups.map((group) => group.tutorialGroup), [3, 4]);
    const states = (await StudentWorkflowEvent.find({ studentId: student._id }).sort({ createdAt: 1 }).lean()).map((e) => e.state);
    assert.deepEqual(states, ['Open', 'Withdrawn', 'Open']);
    await call('PATCH', `/api/swaps/me/${second.body.swapRequest.id}/withdraw`, student);
  });

  await t.test('acting on a request from an out-of-date page explains what happened to it', async () => {
    const requester = await assign(g1);
    const completer = await assign(g2);
    const completedRequest = await open(requester, g1, [g2]);
    assert.equal((await call('PATCH', `/api/swaps/${completedRequest._id}/complete`, completer)).status, 200);
    // The requester's page still shows Open and they click Withdraw
    const late = await call('PATCH', `/api/swaps/me/${completedRequest._id}/withdraw`, requester);
    assert.equal(late.status, 409);
    assert.match(late.body.message, /already completed/);

    const other = await assign(g2);
    const withdrawnRequest = await open(requester, g2, [g1]);
    await call('PATCH', `/api/swaps/me/${withdrawnRequest._id}/withdraw`, requester);
    const tooLate = await call('PATCH', `/api/swaps/${withdrawnRequest._id}/complete`, other);
    assert.equal(tooLate.status, 409);
    assert.match(tooLate.body.message, /was withdrawn/);
    const again = await call('PATCH', `/api/swaps/me/${withdrawnRequest._id}/withdraw`, requester);
    assert.match(again.body.message, /was withdrawn/);
  });

  await t.test('eligible groups include the student\'s own schedule for comparison', async () => {
    const student = await assign(g3);
    const { body } = await call('GET', '/api/swaps/eligible-groups', student);
    assert.deepEqual(body.currentSchedule.courses.map((course) => course.code), ['CSEN 501', 'MATH 501']);
    assert.ok(body.currentSchedule.calendar.some((entry) => entry.type === 'Tutorial' && entry.groupNumber === 3));
    assert.equal(body.currentSchedule.totalCreditHours, 8);
  });

  await t.test('the deadline day itself is still open', async () => {
    await AcademicTerm.updateOne({ _id: term._id }, { $set: { swapDeadline: new Date() } });
    const student = await assign(g1);
    const created = await call('POST', '/api/swaps/me', student, { desiredTemplateIds: [id(g2)] });
    assert.equal(created.status, 201);
    await call('PATCH', `/api/swaps/me/${created.body.swapRequest.id}/withdraw`, student);
  });

  await t.test('after the deadline day: no submissions, no completions, open requests expire once', async () => {
    const requester = await assign(g3);
    const completer = await assign(g4);
    const request = await open(requester, g3, [g4]);
    await AcademicTerm.updateOne({ _id: term._id }, { $set: { swapDeadline: new Date(Date.now() - 2 * day) } });

    assert.deepEqual((await call('GET', '/api/swaps/open', completer)).body.items, []);
    const late = await call('PATCH', `/api/swaps/${request._id}/complete`, completer);
    assert.equal(late.status, 409);
    assert.equal((await SwapRequest.findById(request._id).lean()).status, 'Expired');
    assert.equal(String((await scheduleOf(requester)).templateId), id(g3));
    assert.equal((await call('POST', '/api/swaps/me', completer, { desiredTemplateIds: [id(g3)] })).status, 409);

    const eligible = await call('GET', '/api/swaps/eligible-groups', completer);
    assert.equal(eligible.body.swapOpen, false);
    await Promise.all([call('GET', '/api/swaps/me', requester), call('GET', '/api/swaps/me', requester)]);
    assert.equal(await StudentWorkflowEvent.countDocuments({ referenceId: String(request._id), state: 'Expired' }), 1);
  });
});
