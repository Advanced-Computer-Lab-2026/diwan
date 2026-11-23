import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import nodemailer from 'nodemailer';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Notification from '../models/notification.js';
import SemesterGpa from '../models/semester-gpa.js';
import Student from '../models/student.js';

// Req 118: Administrators record semester GPAs; the second probation semester in a row warns the student once
test('semester GPA API and probation warning', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  delete process.env.SMTP_HOST;
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('semester_gpa_test'));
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
  const emails = [];
  // Emails are sent after the response, without being awaited; wait for them
  const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
  t.mock.method(console, 'log', (text) => emails.push(text));
  const warningsTo = (student) => emails.filter((text) => text.includes(`To: ${student.email}`) && text.includes('two consecutive semesters'));
  const record = (student, academicYear, season, gpa, actor = admin) =>
    call('PUT', `/api/semester-gpas/students/${student.studentId}`, actor, { academicYear, season, gpa });

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({ fullName: 'Advisor', email: 'advisor@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const makeStudent = (n, extra) => ({
    fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`, passwordHash, studentId: `64-1000${n}`,
    studentType: 'Advising', major: 'CS', currentSemester: 5, gpa: 2.0, ...extra,
  });
  const [sara, normal, inactive, racer, gapped, sara2, retried] = await Student.create([
    makeStudent(1, { fullName: 'Sara Ali' }), makeStudent(2, { studentType: 'Normal' }), makeStudent(3, { isActive: false }),
    makeStudent(4), makeStudent(5), makeStudent(6), makeStudent(7),
  ]);

  await t.test('only Administrators can record or view semester GPAs', async () => {
    assert.equal((await call('GET', `/api/semester-gpas/students/${sara.studentId}`)).status, 401);
    for (const actor of [coordinator, advisor, sara]) {
      assert.equal((await call('GET', `/api/semester-gpas/students/${sara.studentId}`, actor)).status, 403);
      assert.equal((await record(sara, '2025/2026', 'Winter', 3.8, actor)).status, 403);
    }
  });

  await t.test('invalid semesters and GPAs are refused with a reason', async () => {
    for (const [body, reason] of [
      [{ academicYear: '2025-2026', season: 'Winter', gpa: 3 }, 'Academic year must look like 2025/2026'],
      [{ academicYear: '2025/2027', season: 'Winter', gpa: 3 }, 'The second year must be the first year + 1, e.g. 2025/2026'],
      [{ academicYear: '2025/2026', season: 'Fall', gpa: 3 }, 'Season must be Winter, Spring or Summer'],
      [{ academicYear: '2025/2026', season: 'Winter', gpa: 5.5 }, 'GPA must be between 0.7 and 5.0'],
      [{ academicYear: '2025/2026', season: 'Winter', gpa: 0.5 }, 'GPA must be between 0.7 and 5.0'],
      [{ academicYear: '', season: 'Winter', gpa: 3 }, 'Enter the academic year'],
      [{ academicYear: '2025/2026', season: 'Winter' }, 'Enter the GPA'],
    ]) {
      const { status, body: response } = await call('PUT', `/api/semester-gpas/students/${sara.studentId}`, admin, body);
      assert.equal(status, 400);
      assert.ok(response.errors.includes(reason), reason);
    }
    assert.equal((await call('PUT', '/api/semester-gpas/students/not-an-id', admin, { academicYear: '2025/2026', season: 'Winter', gpa: 3 })).status, 400);
    assert.equal((await record({ studentId: '99-99999' }, '2025/2026', 'Winter', 3)).status, 404);
  });

  await t.test('a first probation semester is recorded without a warning and updates the current GPA', async () => {
    const { status, body } = await record(sara, '2025/2026', 'Winter', 3.8);
    assert.equal(status, 200);
    assert.equal(body.warningSent, false);
    assert.equal(body.semesterGpa.standing, 'Probation');
    assert.deepEqual(body.student, { studentId: '64-10001', fullName: 'Sara Ali', studentType: 'Advising', gpa: 3.8, academicStanding: 'Probation' });
    assert.equal((await Student.findById(sara._id)).gpa, 3.8);
    await settle();
    assert.equal(warningsTo(sara).length, 0);
  });

  await t.test('the second probation semester in a row warns the student by email and in-app', async () => {
    const { body } = await record(sara, '2025/2026', 'Spring', 3.9);
    assert.equal(body.warningSent, true);
    assert.ok(body.semesterGpa.probationWarningSentAt);
    await settle();
    const [email] = warningsTo(sara);
    assert.match(email, /Subject: Diwan: Warning: two consecutive semesters on academic probation/);
    assert.match(email, /Winter 2025\/2026 \(GPA 3\.80\) and Spring 2025\/2026 \(GPA 3\.90\)/);
    assert.match(email, /may be exposed to termination from the university/);
    const notification = await Notification.findOne({ userId: sara._id }).lean();
    assert.equal(notification.link, '/academic-history/64-10001');
  });

  await t.test('correcting that semester or a third probation semester does not warn again', async () => {
    assert.equal((await record(sara, '2025/2026', 'Spring', 3.95)).body.warningSent, false);
    assert.equal((await record(sara, '2025/2026', 'Summer', 3.75)).body.warningSent, false);
    await settle();
    assert.equal(warningsTo(sara).length, 1);
    const { body } = await call('GET', `/api/semester-gpas/students/${sara.studentId}`, admin);
    assert.deepEqual(body.items.map(({ season, gpa, standing }) => [season, gpa, standing]), [
      ['Winter', 3.8, 'Probation'], ['Spring', 3.95, 'Probation'], ['Summer', 3.75, 'Probation'],
    ]);
  });

  await t.test('correcting an older semester keeps the latest semester as the current GPA', async () => {
    await record(sara, '2025/2026', 'Winter', 3.2);
    assert.equal((await Student.findById(sara._id)).gpa, 3.75);
  });

  await t.test('normal and deactivated students are never warned', async () => {
    for (const student of [normal, inactive]) {
      await record(student, '2025/2026', 'Winter', 3.8);
      assert.equal((await record(student, '2025/2026', 'Spring', 3.9)).body.warningSent, false);
      await settle();
      assert.equal(warningsTo(student).length, 0);
    }
    assert.equal(await SemesterGpa.countDocuments({ studentId: inactive._id, probationWarningSentAt: { $ne: null } }), 0);
  });

  await t.test('a missing Spring breaks the run, but a skipped Summer does not', async () => {
    await record(gapped, '2025/2026', 'Winter', 3.8);
    assert.equal((await record(gapped, '2025/2026', 'Summer', 3.9)).body.warningSent, false);
    // Spring 2025/2026 on probation, no Summer, then Winter 2026/2027 on probation: consecutive semesters
    await record(sara2, '2025/2026', 'Spring', 3.8);
    assert.equal((await record(sara2, '2026/2027', 'Winter', 3.9)).body.warningSent, true);
  });

  await t.test('a failed warning email is reported and retried on the next save', async () => {
    process.env.SMTP_HOST = 'smtp.test';
    const mock = t.mock.method(nodemailer, 'createTransport', () => ({ sendMail: async () => { throw new Error('SMTP is down'); } }));
    await record(retried, '2025/2026', 'Winter', 3.8);
    const failed = (await record(retried, '2025/2026', 'Spring', 3.9)).body;
    assert.deepEqual([failed.warningSent, failed.warningFailed], [false, true]);
    assert.equal(await Notification.countDocuments({ userId: retried._id }), 0);
    mock.mock.restore();
    delete process.env.SMTP_HOST;
    const again = (await record(retried, '2025/2026', 'Spring', 3.9)).body;
    assert.deepEqual([again.warningSent, again.warningFailed], [true, false]);
    assert.equal(await Notification.countDocuments({ userId: retried._id }), 1);
  });

  await t.test('two saves of the second probation semester at once warn only once', async () => {
    await record(racer, '2025/2026', 'Winter', 3.8);
    const results = await Promise.all([record(racer, '2025/2026', 'Spring', 3.9), record(racer, '2025/2026', 'Spring', 3.9)]);
    assert.deepEqual(results.map((r) => r.status), [200, 200]);
    assert.equal(results.filter((r) => r.body.warningSent).length, 1);
    await settle();
    assert.equal(warningsTo(racer).length, 1);
    assert.equal(await SemesterGpa.countDocuments({ studentId: racer._id }), 2);
  });
});
