import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import AcademicTerm from '../models/academic-term.js';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';

// Req 31: staff can open any student's schedule; students only see their own when ready
test('schedule visibility API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('schedule_visibility_test'));
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, actor) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(actor && { Cookie: `token=${jwt.sign({ id: String(actor._id) }, process.env.JWT_SECRET)}` }),
      },
    });
    return { status: response.status, body: await response.json() };
  };

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({
    fullName: 'Advisor', email: 'advisor@guc.edu.eg', passwordHash, inAdvisingSystem: true,
  });
  const advising = await Student.create({
    fullName: 'Nour Adel', email: 'nour.adel@student.guc.edu.eg', passwordHash,
    studentId: '64-11872', studentType: 'Advising', major: 'DMET', currentSemester: 5, gpa: 2.4,
    advisorId: advisor._id,
  });
  const otherAdvising = await Student.create({
    fullName: 'Omar Hassan', email: 'omar.hassan@student.guc.edu.eg', passwordHash,
    studentId: '64-10234', studentType: 'Advising', major: 'CS', currentSemester: 5, gpa: 3.8,
    advisorId: advisor._id,
  });
  const normal = await Student.create({
    fullName: 'Ali Mahmoud', email: 'ali.mahmoud@student.guc.edu.eg', passwordHash,
    studentId: '67-10112', studentType: 'Normal', major: 'CS', currentSemester: 3, gpa: 1.7,
  });

  const day = 86400000;
  const term = await AcademicTerm.create({
    season: 'Winter', academicYear: '2026/2027',
    termStart: new Date(Date.now() - day), termEnd: new Date(Date.now() + 100 * day),
    teachingStart: new Date(Date.now() - day), teachingEnd: new Date(Date.now() + 90 * day),
    advisingDeadline: new Date(Date.now() + 10 * day), swapDeadline: new Date(Date.now() + 20 * day),
    createdBy: admin._id,
  });
  const draft = await StudentSchedule.create({
    studentId: advising._id, termId: term._id, status: 'Draft', courseIds: [], slotIds: [],
  });
  await StudentSchedule.create({
    studentId: normal._id, termId: term._id, status: 'Processed', courseIds: [], slotIds: [],
  });

  const staffPath = `/api/schedules/students/${advising.studentId}?termId=${term._id}`;
  const mePath = `/api/schedules/me?termId=${term._id}`;

  await t.test('staff can open a Draft advising schedule read-only', async () => {
    for (const actor of [advisor, coordinator, admin]) {
      const view = await call('GET', staffPath, actor);
      assert.equal(view.status, 200, actor.role);
      assert.equal(view.body.status, 'Draft');
      assert.equal(view.body.canDownload, false);
    }
  });

  await t.test('an advising student cannot see a Draft on /me, and cannot open another student', async () => {
    assert.equal((await call('GET', mePath, advising)).status, 404);
    assert.equal((await call('GET', staffPath, advising)).status, 403);
    assert.equal((await call('GET', `/api/schedules/students/${advising.studentId}?termId=${term._id}`, otherAdvising)).status, 403);
    assert.equal((await call('GET', `/api/schedules/students/${advising.studentId}?termId=${term._id}`, normal)).status, 403);
  });

  await t.test('Ready for Student Review is visible to the advising student', async () => {
    await StudentSchedule.updateOne({ _id: draft._id }, { $set: { status: 'Ready for Student Review' } });
    const mine = await call('GET', mePath, advising);
    assert.equal(mine.status, 200);
    assert.equal(mine.body.status, 'Ready for Student Review');
    assert.equal(mine.body.canDownload, false);
    assert.equal(mine.body.canRequestSlotChange, true);
  });

  await t.test('a review-ready schedule remains visible after the advising deadline but no longer accepts slot changes', async () => {
    await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: new Date(Date.now() - 2 * day) } });
    const mine = await call('GET', mePath, advising);
    assert.equal(mine.status, 200);
    assert.equal(mine.body.status, 'Ready for Student Review');
    assert.equal(mine.body.canRequestSlotChange, false);
  });

  await t.test('a future term with an open deadline stays viewable but cannot start a current-term slot change', async () => {
    const later = await AcademicTerm.create({
      season: 'Spring', academicYear: term.academicYear, createdBy: admin._id,
      termStart: new Date(Date.now() + 110 * day), termEnd: new Date(Date.now() + 200 * day),
      teachingStart: new Date(Date.now() + 111 * day), teachingEnd: new Date(Date.now() + 190 * day),
      advisingDeadline: new Date(Date.now() + 120 * day), swapDeadline: new Date(Date.now() + 125 * day),
    });
    await StudentSchedule.create({ studentId: advising._id, termId: later._id, status: 'Ready for Student Review' });
    const future = await call('GET', `/api/schedules/me?termId=${later._id}`, advising);
    assert.equal(future.status, 200);
    assert.equal(future.body.canRequestSlotChange, false);
  });

  await t.test('Processed schedules can be downloaded and normal students use /me', async () => {
    await StudentSchedule.updateOne({ _id: draft._id }, { $set: { status: 'Processed' } });
    const mine = await call('GET', mePath, advising);
    assert.equal(mine.status, 200);
    assert.equal(mine.body.canDownload, true);
    assert.equal(mine.body.canRequestSlotChange, false);

    const normalMine = await call('GET', `/api/schedules/me?termId=${term._id}`, normal);
    assert.equal(normalMine.status, 200);
    assert.equal(normalMine.body.canDownload, true);

    assert.equal((await call('GET', staffPath)).status, 401);
    assert.equal((await call('GET', `/api/schedules/students/99-00000?termId=${term._id}`, admin)).status, 404);
  });
});
