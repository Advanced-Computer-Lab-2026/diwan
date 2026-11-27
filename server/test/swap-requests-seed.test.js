import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Admin from '../models/admin.js';
import Coordinator from '../models/coordinator.js';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import Notification from '../models/notification.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import SwapRequest, { SWAP_REQUEST_STATUSES } from '../models/swap-request.js';
import { courses } from '../seed/data/courses.js';
import { offerings, templates } from '../seed/data/schedules.js';
import { advisingStudents, normalStudents } from '../seed/data/users.js';
import { swapPlacements, swapRequests, swapStudents, tutorialFourSlots } from '../seed/data/swap-requests.js';
import { seedSchedules } from '../seed/schedules-seed.js';
import { resetSwapRequests, seedSwapRequests } from '../seed/swap-requests-seed.js';

const allNormal = new Map([...normalStudents, ...swapStudents].map((student) => [student.studentId, student]));
const groupOf = new Map(swapPlacements.flatMap(({ tutorialGroup, students }) => students.map((id) => [id, tutorialGroup])));

// Req 35-39: the seed data describes a consistent situation before anything is written
test('swap request seed data is internally consistent', () => {
  assert.deepEqual([...new Set(swapRequests.map((r) => r.status))].sort(), [...SWAP_REQUEST_STATUSES].sort());
  assert.equal(groupOf.size, swapPlacements.flatMap(({ students }) => students).length, 'each student is placed once');
  for (const id of templates[0].students) assert.equal(groupOf.get(id), 1, `${id} stays in Tutorial 1 where seedSchedules puts them`);
  for (const [id] of groupOf) {
    const student = allNormal.get(id);
    assert.ok(student, `unknown normal student ${id}`);
    assert.equal(student.major, 'CS');
    assert.equal(student.currentSemester, 5);
  }
  for (const student of swapStudents) {
    assert.ok(!normalStudents.some((s) => s.studentId === student.studentId || s.email === student.email), `${student.studentId} already exists`);
  }

  const open = swapRequests.filter((r) => r.status === 'Open');
  assert.equal(new Set(open.map((r) => r.studentId)).size, open.length, 'one open request per student');
  for (const request of swapRequests) {
    assert.ok(groupOf.has(request.studentId), `${request.studentId} has no group`);
    assert.ok(request.desiredGroups.length > 0);
    assert.ok(!request.desiredGroups.includes(request.currentGroup), 'a student cannot ask for their own group');
    if (request.status === 'Open') assert.equal(request.currentGroup, groupOf.get(request.studentId), 'open requests offer the current group');
    if (request.status === 'Completed') {
      assert.ok(request.desiredGroups.includes(request.completedGroup));
      assert.equal(groupOf.get(request.studentId), request.completedGroup, 'the requester is now in the group they moved into');
      assert.equal(groupOf.get(request.completedBy), request.currentGroup, 'the completer is now in the group they took');
    } else {
      assert.equal(request.completedBy, undefined);
    }
  }
  assert.ok(open.some((r) => r.desiredGroups.length > 1), 'shows a request with several desired groups');

  const codes = new Set(offerings.map((offering) => offering.code));
  for (const slot of tutorialFourSlots) assert.ok(codes.has(slot.code), `no ${slot.code} offering`);
});

// The seed runs on a fresh database, every persona sees what the data file promises, and the reset restores it
test('swap request seed and reset work end to end', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('swap_seed_test'));
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, studentId) => {
    const student = await Student.findOne({ studentId }).lean();
    const response = await fetch(`${base}${path}`, { method, headers: { Cookie: `token=${jwt.sign({ id: String(student._id) }, process.env.JWT_SECRET)}` } });
    return { status: response.status, body: await response.json() };
  };
  const get = (path, studentId) => call('GET', path, studentId);

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const day = 86400000;
  await AcademicTerm.create({
    // Started a month ago, like the seeded Winter term, so both swap windows fall inside it
    season: 'Winter', academicYear: '2026/2027', termStart: new Date(Date.now() - 30 * day), termEnd: new Date(Date.now() + 90 * day),
    teachingStart: new Date(Date.now() - 30 * day), teachingEnd: new Date(Date.now() + 80 * day),
    advisingDeadline: new Date(Date.now() - 5 * day), swapDeadline: new Date(Date.now() - 10 * day), createdBy: admin._id,
  });
  const codes = new Set(offerings.map((offering) => offering.code));
  await Course.insertMany(courses.filter((course) => codes.has(course.code)).map((course) => ({ ...course, prerequisites: [], createdBy: admin._id })));
  await Student.insertMany([
    ...normalStudents.map((student) => ({ ...student, studentType: 'Normal', passwordHash })),
    ...advisingStudents.map(({ advisorEmail, ...student }) => ({ ...student, studentType: 'Advising', passwordHash })),
  ]);

  await seedSchedules({ adminId: admin._id, coordinatorId: coordinator._id });
  assert.match(await seedSwapRequests({ coordinatorId: coordinator._id }), /10 swap requests/);

  const groupNow = async (studentId) => (await get('/api/swaps/eligible-groups', studentId)).body.currentGroup.tutorialGroup;
  const openFor = async (studentId) => (await get('/api/swaps/open', studentId)).body.items
    .map((item) => `${item.currentGroup.tutorialGroup}->${item.desiredGroups.map((g) => g.tutorialGroup).join('|')}`).sort();
  const historyOf = async (studentId) => (await get('/api/swaps/me', studentId)).body.items
    .map((item) => `${item.status}${item.submittedByYou ? '' : ' (you accepted)'}`).sort();
  const assertSeatsMatch = async () => {
    const schedules = await StudentSchedule.find({}).lean();
    for (const slot of await Slot.find({}).lean()) {
      const students = schedules.filter((schedule) => schedule.slotIds.some((id) => id.equals(slot._id))).length;
      assert.equal(slot.assignedCount, students, `${slot.type} ${slot.groupNumber}`);
    }
  };
  const assertScenarios = async () => {
    for (const [studentId, tutorialGroup] of groupOf) assert.equal(await groupNow(studentId), tutorialGroup, `${studentId} is in Tutorial ${tutorialGroup}`);
    assert.deepEqual(await openFor('64-18105'), ['1->22', '1->22|4'], 'A: Mohamed Asser');
    assert.deepEqual(await openFor('64-18125'), ['1->22|4', '22->4'], 'B: Hassan Fathy');
    assert.deepEqual(await openFor('64-18106'), ['1->22', '1->22|4'], 'C: Omar sees requests');
    assert.deepEqual(await historyOf('64-18106'), ['Open'], 'C/D: Omar has one open request');
    assert.deepEqual(await historyOf('64-18124'), [], 'E: Farida has no requests');
    assert.deepEqual(await openFor('64-10972'), ['4->1'], 'F: Malak');
    assert.deepEqual(await historyOf('64-18123'), ['Completed'], 'G: Salma');
    assert.deepEqual(await historyOf('64-18121'), ['Completed (you accepted)'], 'G: Youssef');
    assert.deepEqual(await historyOf('64-18125'), ['Withdrawn'], 'H: Hassan');
    assert.deepEqual(await historyOf('64-10972'), ['Expired'], 'H: Malak');
    assert.equal((await get('/api/swaps/eligible-groups', '67-10112')).status, 404, 'I: Ali');
    assert.deepEqual(await historyOf('64-18105'), ['Completed', 'Expired', 'Withdrawn'], 'J: Asser history');
    await assertSeatsMatch();
  };

  await t.test('opens the swap window and seeds a request in every status', async () => {
    const term = await AcademicTerm.findOne({ season: 'Winter' }).lean();
    assert.ok(term.swapDeadline > new Date());
    assert.deepEqual((await SwapRequest.distinct('status')).sort(), [...SWAP_REQUEST_STATUSES].sort());
    // Two windows: requests that expired opened and closed before the extended window's first request, inside the term
    const requests = await SwapRequest.find().lean();
    const expired = requests.filter((r) => r.status === 'Expired');
    const later = requests.filter((r) => r.status !== 'Expired');
    const latestExpiry = Math.max(...expired.map((r) => r.closedAt.getTime()));
    assert.ok(later.every((r) => r.createdAt.getTime() > latestExpiry), 'no request opens before the first window has closed');
    assert.ok(expired.every((r) => r.createdAt >= term.termStart && r.createdAt < r.closedAt), 'expired requests opened in the term, before they expired');
    const salma = await Student.findOne({ studentId: '64-18123' }).lean();
    assert.ok(await Notification.exists({ userId: salma._id, message: /^Your whole-schedule swap is complete/ }));
    // Req 117: Mohamed Asser's own history and the open requests he can accept
    const asser = await Student.findOne({ studentId: '64-18105' }).lean();
    for (const message of [/^Your whole-schedule swap request expired/, /^Your whole-schedule swap is complete/, /^A whole-schedule swap into your group/]) {
      assert.ok(await Notification.exists({ userId: asser._id, message }), String(message));
    }
  });

  await t.test('every scenario in the data file works as described', assertScenarios);

  await t.test('the scenarios can be used: Omar is blocked, Mohamed accepts, Farida submits', async () => {
    const ziadsRequest = (await get('/api/swaps/open', '64-18105')).body.items.find((item) => item.desiredGroups.length === 1);
    assert.equal((await call('PATCH', `/api/swaps/${ziadsRequest.id}/complete`, '64-18106')).status, 409);
    assert.equal((await call('PATCH', `/api/swaps/${ziadsRequest.id}/complete`, '64-18105')).status, 200);
    assert.equal(await groupNow('64-18105'), 1);
    assert.equal(await groupNow('64-10458'), 22);
  });

  await t.test('npm run seed:swaps puts everything back, and can run again', async () => {
    const omarsRequest = (await get('/api/swaps/me', '64-18106')).body.items[0];
    await call('PATCH', `/api/swaps/me/${omarsRequest.id}/withdraw`, '64-18106');
    assert.match(await resetSwapRequests(), /Reset swap data: 10 swap requests/);
    await assertScenarios();
    const notifications = await Notification.countDocuments();
    assert.match(await resetSwapRequests(), /10 swap requests/);
    assert.equal(await Notification.countDocuments(), notifications, 'a reset replaces the swap notifications, never doubles them');
    await assertScenarios();
    assert.equal(await SwapRequest.countDocuments(), swapRequests.length);
    assert.equal(await StudentWorkflowEvent.countDocuments({ scope: 'swap' }), swapRequests.length + swapRequests.filter((r) => r.completedBy).length);
    assert.equal(await Student.countDocuments({ studentId: { $in: swapStudents.map((s) => s.studentId) } }), swapStudents.length);
  });
});
