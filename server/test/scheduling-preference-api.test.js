import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../models/user.js';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Student from '../models/student.js';
import AcademicTerm from '../models/academic-term.js';
import SchedulingPreference from '../models/scheduling-preference.js';

test('scheduling preference API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('scheduling_preferences_test'));
  await Promise.all([User.init(), AcademicTerm.init(), SchedulingPreference.init()]);
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${server.address().port}`;
  const passwordHash = await bcrypt.hash('test-password-only', 4);
  const staff = (fullName, email, extra = {}) => ({ fullName, email, passwordHash, ...extra });
  const admin = await Admin.create(staff('Admin', 'admin@guc.edu.eg'));
  const coordinator = await Coordinator.create(staff('Coordinator', 'coordinator@guc.edu.eg'));
  const advisor = await Advisor.create(staff('Advisor', 'advisor@guc.edu.eg', { inAdvisingSystem: true }));
  const outsideAdvisor = await Advisor.create(staff('Outside', 'outside@guc.edu.eg'));
  const makeStudent = (n, extra = {}) => ({
    fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`,
    passwordHash, studentId: `64-${10000 + n}`, studentType: 'Advising',
    major: 'CS', currentSemester: 4, gpa: 2.1, ...extra,
  });
  const [first, second, empty, normal] = await Student.create([
    makeStudent(1, { advisorId: advisor._id }),
    makeStudent(2, { advisorId: advisor._id }),
    makeStudent(3),
    makeStudent(4, { studentType: 'Normal' }),
  ]);
  const token = (actor) => jwt.sign({ id: actor._id }, process.env.JWT_SECRET);
  const request = async (path, actor = admin, options = {}) => {
    const response = await fetch(`${base}${path}`, {
      ...options,
      headers: {
        ...(actor ? { Cookie: `token=${token(actor)}` } : {}),
        ...options.headers,
      },
    });
    const text = await response.text();
    let body;
    try { body = JSON.parse(text); } catch { body = { raw: text }; }
    return { status: response.status, body };
  };
  const body = {
    preferredDays: ['Sunday', 'Tuesday'],
    avoidedDays: ['Thursday'],
    preferredTimes: [{ start: '09:00', end: '12:00' }],
    avoidedTimes: [{ start: '14:00', end: '16:00' }],
    preferredGroups: [2, 4],
    daysOff: ['Saturday'],
    priorityOrder: ['preferredDays', 'preferredTimes', 'preferredGroups', 'avoidedDays', 'avoidedTimes', 'daysOff'],
    note: '  Keep mornings free.  ',
  };
  const put = (actor, value) => request('/api/scheduling-preferences/me', actor, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value),
  });
  const deadline = new Date(Date.now() + 86400000);
  const term = await AcademicTerm.create({
    season: 'Spring', academicYear: '2026/2027',
    termStart: new Date(Date.now() - 86400000), termEnd: new Date(Date.now() + 86400000 * 30),
    teachingStart: new Date(Date.now() - 43200000), teachingEnd: new Date(Date.now() + 86400000 * 20),
    advisingDeadline: deadline, swapDeadline: deadline, createdBy: admin._id,
  });

  await t.test('access rules and stable empty responses', async () => {
    assert.equal((await request('/api/scheduling-preferences/me', null)).status, 401);
    assert.equal((await request('/api/scheduling-preferences/me', normal)).status, 403);
    assert.equal((await request('/api/scheduling-preferences/me', admin)).status, 403);
    assert.equal((await request('/api/scheduling-preferences/students/64-10001', outsideAdvisor)).status, 403);
    const own = await request('/api/scheduling-preferences/me', first);
    assert.equal(own.status, 200);
    assert.equal(own.body.canEdit, true);
    assert.deepEqual(own.body.preferences, {
      id: null, updatedAt: null, preferredDays: [], avoidedDays: [], preferredTimes: [], avoidedTimes: [],
      preferredGroups: [], daysOff: [], priorityOrder: [], note: '',
    });
    assert.equal((await request('/api/scheduling-preferences/students/64-10003', admin)).status, 403);
    const empty = await request('/api/scheduling-preferences/students/64-10003', coordinator);
    assert.equal(empty.status, 200);
    assert.equal(empty.body.preferences.note, '');
    assert.equal((await request('/api/scheduling-preferences/students/64-10001', advisor)).status, 200);
    assert.equal((await request('/api/scheduling-preferences/students/64-10001', coordinator)).status, 200);
  });

  await t.test('save, read, update, clear, priority order, and isolation', async () => {
    const saved = await put(first, body);
    assert.equal(saved.status, 200);
    assert.equal(saved.body.preferences.note, 'Keep mornings free.');
    assert.deepEqual(saved.body.preferences.priorityOrder, body.priorityOrder);
    assert.match(saved.body.preferences.updatedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    const firstUpdatedAt = saved.body.preferences.updatedAt;
    assert.deepEqual((await request('/api/scheduling-preferences/me', first)).body.preferences.preferredGroups, [2, 4]);
    assert.equal((await request('/api/scheduling-preferences/me', second)).body.preferences.id, null);
    await new Promise((resolve) => setTimeout(resolve, 2));
    const updated = await put(first, { preferredDays: ['Monday'], priorityOrder: ['preferredDays'], note: 'updated' });
    assert.equal(updated.status, 200);
    assert.match(updated.body.preferences.updatedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.ok(new Date(updated.body.preferences.updatedAt) > new Date(firstUpdatedAt));
    assert.deepEqual(updated.body.preferences.avoidedDays, []);
    const cleared = await put(first, {});
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.preferences.note, '');
    assert.equal((await SchedulingPreference.countDocuments({ studentId: second._id })).valueOf(), 0);
    assert.equal((await put(second, body)).status, 200);
    assert.notEqual((await request('/api/scheduling-preferences/me', first)).body.preferences.id,
      (await request('/api/scheduling-preferences/me', second)).body.preferences.id);
  });

  await t.test('malformed IDs, unknown students, and validation rules return 400', async () => {
    assert.equal((await request('/api/scheduling-preferences/students/not-an-id', coordinator)).status, 400);
    assert.equal((await request('/api/scheduling-preferences/students/64-99999', coordinator)).status, 404);
    const invalid = [
      [{ unknown: [] }],
      [{ preferredDays: ['Friday'] }],
      [{ preferredDays: ['Sunday', 'Sunday'] }],
      [{ preferredDays: null }],
      [{ preferredTimes: [{ start: '09:00', end: '09:00' }] }],
      [{ preferredTimes: Array.from({ length: 11 }, () => ({ start: '09:00', end: '10:00' })) }],
      [{ preferredGroups: [1, 1] }],
      [{ preferredGroups: [0] }],
      [{ preferredGroups: Array.from({ length: 21 }, (_, i) => i + 1) }],
      [{ priorityOrder: ['preferredDays', 'preferredDays'] }],
      [{ preferredDays: ['Sunday'], priorityOrder: [] }],
      [{ priorityOrder: ['preferredDays'] }],
      [{ preferredDays: ['Sunday'], avoidedDays: ['Sunday'], priorityOrder: ['preferredDays', 'avoidedDays'] }],
      [{ preferredDays: ['Sunday'], daysOff: ['Sunday'], priorityOrder: ['preferredDays', 'daysOff'] }],
      [{ note: 'x'.repeat(501) }],
      [null],
      [[]],
    ];
    for (const [index, [value]] of invalid.entries()) {
      assert.equal((await put(first, value)).status, 400, `${index}: ${JSON.stringify(value)}`);
    }
  });

  // Sprint 1 feedback: staff see preferences while viewing or updating a schedule after the deadline
  await t.test('staff read preferences for a chosen term and after advising closes', async () => {
    const forTerm = await request(`/api/scheduling-preferences/students/64-10002?termId=${term._id}`, advisor);
    assert.equal(forTerm.status, 200);
    assert.deepEqual(forTerm.body.preferences.preferredGroups, [2, 4]);
    assert.equal((await request('/api/scheduling-preferences/students/64-10002?termId=bad', advisor)).status, 400);
    assert.equal((await request(`/api/scheduling-preferences/students/64-10002?termId=${new mongoose.Types.ObjectId()}`, advisor)).status, 404);

    await AcademicTerm.collection.updateOne({ _id: term._id }, { $set: { advisingDeadline: new Date(Date.now() - 86400000) } });
    const closed = await request('/api/scheduling-preferences/students/64-10002', coordinator);
    assert.equal(closed.status, 200);
    assert.deepEqual(closed.body.preferences.preferredGroups, [2, 4]);
    assert.equal(closed.body.term.season, 'Spring');
    await AcademicTerm.collection.updateOne({ _id: term._id }, { $set: { advisingDeadline: deadline } });
  });

  await t.test('closed and missing advising terms return 409', async () => {
    await AcademicTerm.collection.updateMany({}, { $set: { advisingDeadline: new Date(Date.now() - 86400000) } });
    assert.equal((await put(first, body)).status, 409);
    assert.equal((await request('/api/scheduling-preferences/me', first)).body.canEdit, false);
    await AcademicTerm.deleteMany({});
    assert.equal((await put(first, body)).status, 409);
    assert.equal((await request('/api/scheduling-preferences/me', first)).body.term, null);
  });
});
