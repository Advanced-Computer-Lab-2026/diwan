import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Student from '../models/student.js';
import User from '../models/user.js';

// Req 10: Administrator activates or deactivates accounts; history is kept
test('user account status API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('user_account_test'));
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
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  };

  const password = 'fixture-password-only';
  const passwordHash = await bcrypt.hash(password, 4);
  const admin = await Admin.create({ fullName: 'Admin One', email: 'admin.one@guc.edu.eg', passwordHash });
  const otherAdmin = await Admin.create({ fullName: 'Admin Two', email: 'admin.two@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({
    fullName: 'Advisor', email: 'advisor@guc.edu.eg', passwordHash, inAdvisingSystem: true,
  });
  const student = await Student.create({
    fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg', passwordHash,
    studentId: '64-12345', studentType: 'Advising', major: 'CS', currentSemester: 5, gpa: 2.1,
    advisorId: advisor._id,
    advisorHistory: [{ advisorId: advisor._id, assignedBy: coordinator._id, assignedAt: new Date() }],
  });

  const statusPath = (id) => `/api/users/${id}/status`;

  await t.test('only an Administrator may list accounts or change status', async () => {
    assert.equal((await call('GET', '/api/users')).status, 401);
    assert.equal((await call('GET', '/api/users', coordinator)).status, 403);
    assert.equal((await call('GET', '/api/users', advisor)).status, 403);
    assert.equal((await call('GET', '/api/users', student)).status, 403);
    assert.equal((await call('PATCH', statusPath(student._id), coordinator, { isActive: false })).status, 403);
    assert.equal((await call('PATCH', statusPath(student._id), null, { isActive: false })).status, 401);
  });

  await t.test('lists accounts and filters by role and status', async () => {
    const listed = await call('GET', '/api/users', admin);
    assert.equal(listed.status, 200);
    assert.equal(listed.body.users.length, 5);
    assert.equal((await call('GET', '/api/users?role=student', admin)).body.users.length, 1);
    assert.equal((await call('GET', '/api/users?status=inactive', admin)).body.users.length, 0);
    assert.equal((await call('GET', '/api/users?search=64-12345', admin)).body.users[0].email, student.email);
    assert.equal((await call('GET', '/api/users?role=nope', admin)).status, 400);
  });

  await t.test('rejects an invalid id, a non-boolean body and self-deactivation', async () => {
    assert.equal((await call('PATCH', statusPath('not-an-id'), admin, { isActive: false })).status, 400);
    assert.equal((await call('PATCH', statusPath(student._id), admin, { isActive: 'no' })).status, 400);
    assert.equal((await call('PATCH', statusPath(admin._id), admin, { isActive: false })).status, 409);
    assert.equal((await call('PATCH', statusPath(new mongoose.Types.ObjectId()), admin, { isActive: false })).status, 404);
  });

  await t.test('deactivating blocks login and protected routes, and keeps history', async () => {
    const deactivated = await call('PATCH', statusPath(student._id), admin, { isActive: false });
    assert.equal(deactivated.status, 200);
    assert.equal(deactivated.body.user.isActive, false);
    assert.match(deactivated.body.message, /deactivated/);

    const me = await call('GET', '/api/auth/me', student);
    assert.equal(me.status, 401);
    assert.match(me.body.message, /not active/);

    const login = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: student.email, password }),
    });
    assert.equal(login.status, 403);

    const stored = await Student.findById(student._id).lean();
    assert.equal(stored.isActive, false);
    assert.equal(String(stored.advisorId), String(advisor._id));
    assert.equal(stored.advisorHistory.length, 1);
    assert.equal(stored.studentId, '64-12345');
    assert.equal(await User.countDocuments({ _id: student._id }), 1);
  });

  await t.test('reactivating restores access', async () => {
    const activated = await call('PATCH', statusPath(student._id), otherAdmin, { isActive: true });
    assert.equal(activated.status, 200);
    assert.equal(activated.body.user.isActive, true);
    assert.equal((await call('GET', '/api/auth/me', student)).status, 200);
    assert.equal((await call('GET', '/api/users?status=inactive', admin)).body.users.length, 0);
  });
});
