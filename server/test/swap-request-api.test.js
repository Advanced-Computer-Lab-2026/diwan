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
import ScheduleTemplate from '../models/schedule-template.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import SwapRequest from '../models/swap-request.js';

// Req 35-39: whole-schedule swap requests between normal students
test('swap request API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('swap_request_test'));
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
        ...(body && { 'Content-Type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  };

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const makeStudent = (n, extra = {}) => ({
    fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`, passwordHash,
    studentId: `64-${10000 + n}`, studentType: 'Normal', major: 'CS', currentSemester: 5, ...extra,
  });
  const [alice, bob, carol, dina, emad, advising] = await Student.create([
    makeStudent(1), makeStudent(2), makeStudent(3), makeStudent(4), makeStudent(5), makeStudent(6, { studentType: 'Advising' }),
  ]);

  const day = 86400000;
  const term = await AcademicTerm.create({
    season: 'Winter', academicYear: '2026/2027', termStart: new Date(Date.now() - day), termEnd: new Date(Date.now() + 120 * day),
    teachingStart: new Date(Date.now() - day), teachingEnd: new Date(Date.now() + 100 * day),
    advisingDeadline: new Date(Date.now() + 10 * day), swapDeadline: new Date(Date.now() + 20 * day), createdBy: admin._id,
  });

  const instructor = await Instructor.create({ fullName: 'Dr. Test', email: 'instructor@guc.edu.eg' });
  const course = (code) => Course.create({
    code, name: `Course ${code}`, creditHours: 4, type: 'core',
    studyPlan: [{ major: 'CS', semester: 5 }], offeringSeasons: ['Winter'], createdBy: admin._id,
  });
  const [csen, math, dmet] = await Promise.all([course('CSEN 501'), course('MATH 501'), course('DMET 501')]);
  const offering = (courseDoc) => CourseOffering.create({
    courseId: courseDoc._id, termId: term._id, instructorIds: [instructor._id],
    eligibleGroups: [{ major: 'CS', semester: 5 }], isPublished: true, createdBy: admin._id,
  });
  const [csenOffering, mathOffering, dmetOffering] = await Promise.all([offering(csen), offering(math), offering(dmet)]);
  const slot = (offeringDoc, type, groupNumber, dayName, assignedCount) => Slot.create({
    offeringId: offeringDoc._id, type, groupNumber, lectureGroup: type === 'Lecture' ? null : 1,
    sessions: [{ day: dayName, startTime: '08:30', endTime: '10:00', room: 'C7.01' }], maxCapacity: 30, assignedCount,
  });
  const csenLecture = await slot(csenOffering, 'Lecture', 1, 'Saturday', 5);
  const mathLecture = await slot(mathOffering, 'Lecture', 1, 'Sunday', 5);
  const dmetLecture = await slot(dmetOffering, 'Lecture', 1, 'Monday', 1);
  const tutorial1 = await slot(csenOffering, 'Tutorial', 1, 'Tuesday', 1);
  const tutorial2 = await slot(csenOffering, 'Tutorial', 2, 'Wednesday', 2);
  const tutorial3 = await slot(csenOffering, 'Tutorial', 3, 'Thursday', 1);
  const tutorial4 = await slot(csenOffering, 'Tutorial', 4, 'Thursday', 1);

  const template = (tutorialGroup, slots) => ScheduleTemplate.create({
    termId: term._id, major: 'CS', semester: 5, lectureGroup: 1, tutorialGroup, slotIds: slots.map((s) => s._id), isPublished: true, createdBy: coordinator._id,
  });
  const group1 = await template(1, [csenLecture, tutorial1, mathLecture]);
  const group2 = await template(2, [csenLecture, tutorial2, mathLecture]);
  const group3 = await template(3, [csenLecture, tutorial3, mathLecture]);
  const group4 = await template(4, [csenLecture, tutorial4, mathLecture, dmetLecture]); // an extra course
  const assign = (student, group) => StudentSchedule.create({
    studentId: student._id, termId: term._id, templateId: group._id, slotIds: group.slotIds, status: 'Processed',
  });
  await assign(alice, group1);
  await assign(bob, group2);
  await assign(dina, group2);
  await assign(carol, group3);
  await assign(emad, group4);

  const id = (doc) => String(doc._id);
  let aliceRequestId;

  await t.test('a normal student submits a request; their current group comes from the processed schedule', async () => {
    const { status, body } = await call('POST', '/api/swaps/me', alice, { desiredTemplateIds: [id(group2), id(group3)], currentTemplateId: id(group3) });
    assert.equal(status, 201);
    assert.equal(body.swapRequest.status, 'Open');
    assert.equal(body.swapRequest.currentGroup.id, id(group1));
    assert.deepEqual(body.swapRequest.desiredGroups.map((group) => group.tutorialGroup), [2, 3]);
    aliceRequestId = body.swapRequest.id;
    assert.equal(await StudentWorkflowEvent.countDocuments({ scope: 'swap', referenceId: aliceRequestId, state: 'Open' }), 1);
    // Req 117: the requester and the students in the desired groups are told, without naming the requester
    assert.ok(await Notification.exists({ userId: alice._id, message: /^Your whole-schedule swap request is open/ }));
    const forBob = await Notification.findOne({ userId: bob._id, message: /swap into your group is open/ }).lean();
    assert.ok(forBob && !forBob.message.includes(alice.fullName));
    assert.equal(await Notification.countDocuments({ userId: emad._id }), 0);
  });

  await t.test('only one open request per student, even when submitted twice at once', async () => {
    const again = await call('POST', '/api/swaps/me', alice, { desiredTemplateIds: [id(group3)] });
    assert.equal(again.status, 409);
    const results = await Promise.all([
      call('POST', '/api/swaps/me', carol, { desiredTemplateIds: [id(group1)] }),
      call('POST', '/api/swaps/me', carol, { desiredTemplateIds: [id(group2)] }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    const created = results.find((r) => r.status === 201).body.swapRequest;
    assert.equal((await call('PATCH', `/api/swaps/me/${created.id}/withdraw`, carol)).status, 200);
  });

  await t.test('desired groups must be eligible: same term and exactly the same courses, not the own group', async () => {
    assert.equal((await call('POST', '/api/swaps/me', bob, { desiredTemplateIds: [id(group4)] })).status, 400);
    assert.equal((await call('POST', '/api/swaps/me', bob, { desiredTemplateIds: [id(group2)] })).status, 400);
    assert.equal((await call('POST', '/api/swaps/me', bob, { desiredTemplateIds: [] })).status, 400);
  });

  await t.test('only logged-in normal students', async () => {
    assert.equal((await call('GET', '/api/swaps/me')).status, 401);
    assert.equal((await call('GET', '/api/swaps/me', advising)).status, 403);
    assert.equal((await call('GET', '/api/swaps/open', coordinator)).status, 403);
    assert.equal((await call('POST', '/api/swaps/me', advising, { desiredTemplateIds: [id(group2)] })).status, 403);
  });

  await t.test('open requests are shown only to students in a desired group, without the requester identity', async () => {
    const forBob = await call('GET', '/api/swaps/open', bob);
    assert.equal(forBob.status, 200);
    assert.deepEqual(forBob.body.items.map((item) => item.id), [aliceRequestId]);
    const [item] = forBob.body.items;
    assert.equal(item.currentGroup.tutorialGroup, 1);
    assert.deepEqual(item.currentGroup.courses.map((c) => c.code), ['CSEN 501', 'MATH 501']);
    assert.ok(item.currentGroup.calendar.some((entry) => entry.type === 'Tutorial' && entry.groupNumber === 1));
    assert.deepEqual(item.desiredGroups.map((group) => group.tutorialGroup), [2, 3]);
    const text = JSON.stringify(forBob.body);
    for (const secret of [alice.fullName, alice.studentId, alice.email, id(alice)]) assert.ok(!text.includes(secret));

    assert.deepEqual((await call('GET', '/api/swaps/open', alice)).body.items, []);
    assert.deepEqual((await call('GET', '/api/swaps/open', emad)).body.items, []);
  });

  await t.test('a student outside the desired groups or the requester cannot complete it', async () => {
    assert.equal((await call('PATCH', `/api/swaps/${aliceRequestId}/complete`, alice)).status, 403);
    const outside = await call('PATCH', `/api/swaps/${aliceRequestId}/complete`, emad);
    assert.equal(outside.status, 409);
    assert.match(outside.body.message, /not one of the groups/);
    assert.equal((await call('PATCH', `/api/swaps/${'a'.repeat(24)}/complete`, bob)).status, 404);
  });

  await t.test('two completions at once: only the first succeeds and both whole schedules are exchanged', async () => {
    const results = await Promise.all([
      call('PATCH', `/api/swaps/${aliceRequestId}/complete`, bob),
      call('PATCH', `/api/swaps/${aliceRequestId}/complete`, dina),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    const winner = results[0].status === 200 ? bob : dina;
    const loser = winner === bob ? dina : bob;

    const aliceSchedule = await StudentSchedule.findOne({ studentId: alice._id }).lean();
    const winnerSchedule = await StudentSchedule.findOne({ studentId: winner._id }).lean();
    const loserSchedule = await StudentSchedule.findOne({ studentId: loser._id }).lean();
    assert.equal(String(aliceSchedule.templateId), id(group2));
    assert.deepEqual(aliceSchedule.slotIds.map(String), group2.slotIds.map(String));
    assert.equal(String(winnerSchedule.templateId), id(group1));
    assert.deepEqual(winnerSchedule.slotIds.map(String), group1.slotIds.map(String));
    assert.equal(String(loserSchedule.templateId), id(group2));
    assert.equal(aliceSchedule.status, 'Processed');

    // Seats do not change: each group gains one student and loses one
    const counts = await Slot.find({ _id: { $in: [tutorial1._id, tutorial2._id] } }).sort({ groupNumber: 1 }).lean();
    assert.deepEqual(counts.map((s) => s.assignedCount), [1, 2]);

    assert.equal(await StudentWorkflowEvent.countDocuments({ scope: 'swap', referenceId: aliceRequestId, state: 'Completed' }), 2);
    // Req 117: both students hear their own new group
    assert.ok(await Notification.exists({ userId: alice._id, message: /^Your whole-schedule swap is complete\. You are now in CS semester \d, Group 1 · Tutorial 2/ }));
    assert.ok(await Notification.exists({ userId: winner._id, message: /^Your whole-schedule swap is complete\. You are now in CS semester \d, Group 1 · Tutorial 1/ }));
  });

  await t.test('students see their submitted and completed requests with group details', async () => {
    const mine = await call('GET', '/api/swaps/me', alice);
    assert.equal(mine.status, 200);
    const [request] = mine.body.items;
    assert.equal(request.status, 'Completed');
    assert.equal(request.submittedByYou, true);
    assert.equal(request.currentGroup.tutorialGroup, 1);
    assert.equal(request.completedGroup.tutorialGroup, 2);
    assert.equal(request.term.season, 'Winter');

    const completer = (await SwapRequest.findById(aliceRequestId).lean()).completedBy;
    const theirs = await call('GET', '/api/swaps/me', completer.equals(bob._id) ? bob : dina);
    assert.equal(theirs.body.items[0].submittedByYou, false);
    assert.ok(!JSON.stringify(theirs.body).includes(alice.fullName));
  });

  await t.test('only the owner withdraws, and only an open request', async () => {
    assert.equal((await call('PATCH', `/api/swaps/me/${aliceRequestId}/withdraw`, alice)).status, 409);
    const created = await call('POST', '/api/swaps/me', alice, { desiredTemplateIds: [id(group3)] });
    assert.equal(created.status, 201);
    const requestId = created.body.swapRequest.id;
    assert.equal((await call('PATCH', `/api/swaps/me/${requestId}/withdraw`, carol)).status, 403);
    assert.equal((await call('PATCH', `/api/swaps/me/${'b'.repeat(24)}/withdraw`, alice)).status, 404);
    const withdrawn = await call('PATCH', `/api/swaps/me/${requestId}/withdraw`, alice);
    assert.equal(withdrawn.status, 200);
    assert.equal(withdrawn.body.swapRequest.status, 'Withdrawn');
    assert.equal((await call('PATCH', `/api/swaps/me/${requestId}/withdraw`, alice)).status, 409);
    assert.equal((await call('PATCH', `/api/swaps/${requestId}/complete`, carol)).status, 409);
  });

  await t.test('completion is refused when the requester left their group or the completer has an open request', async () => {
    const created = await call('POST', '/api/swaps/me', carol, { desiredTemplateIds: [id(group2)] });
    assert.equal(created.status, 201);
    const requestId = created.body.swapRequest.id;

    const own = await call('POST', '/api/swaps/me', alice, { desiredTemplateIds: [id(group3)] });
    const blocked = await call('PATCH', `/api/swaps/${requestId}/complete`, alice);
    assert.equal(blocked.status, 409);
    assert.match(blocked.body.message, /Withdraw your own open swap request/);
    await call('PATCH', `/api/swaps/me/${own.body.swapRequest.id}/withdraw`, alice);

    await StudentSchedule.updateOne({ studentId: carol._id }, { $set: { status: 'Draft' } });
    assert.deepEqual((await call('GET', '/api/swaps/open', alice)).body.items, []);
    const stale = await call('PATCH', `/api/swaps/${requestId}/complete`, alice);
    assert.equal(stale.status, 409);
    assert.match(stale.body.message, /no longer in the group/);
    assert.equal((await SwapRequest.findById(requestId).lean()).status, 'Open');
    await StudentSchedule.updateOne({ studentId: carol._id }, { $set: { status: 'Processed' } });
  });

  await t.test('after the swap deadline day, requests cannot be submitted and open ones expire', async () => {
    await AcademicTerm.updateOne({ _id: term._id }, { $set: { swapDeadline: new Date(Date.now() - 2 * day) } });
    const late = await call('POST', '/api/swaps/me', alice, { desiredTemplateIds: [id(group3)] });
    assert.equal(late.status, 409);
    assert.match(late.body.message, /deadline/);

    const carolRequests = await call('GET', '/api/swaps/me', carol);
    const expired = carolRequests.body.items.find((item) => item.desiredGroups[0]?.tutorialGroup === 2 && item.status !== 'Withdrawn');
    assert.equal(expired.status, 'Expired');
    assert.equal((await call('PATCH', `/api/swaps/me/${expired.id}/withdraw`, carol)).status, 409);
    assert.equal(await StudentWorkflowEvent.countDocuments({ scope: 'swap', referenceId: expired.id, state: 'Expired' }), 1);
  });
});
