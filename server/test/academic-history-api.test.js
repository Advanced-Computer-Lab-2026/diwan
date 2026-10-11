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
import Course from '../models/course.js';
import AcademicRecord from '../models/academic-record.js';

test('academic history API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('academic_history_test'));
  await Promise.all([User.init(), Course.init(), AcademicRecord.init()]);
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
  const outside = await Advisor.create(staff('Outside', 'outside@guc.edu.eg'));
  const student = await Student.create({
    fullName: 'Nour Adel', email: 'nour.adel@student.guc.edu.eg', passwordHash,
    studentId: '64-11872', studentType: 'Advising', major: 'CS', currentSemester: 5,
    gpa: 2.4, completedHours: 80, advisorId: advisor._id,
  });
  const other = await Student.create({
    fullName: 'Other', email: 'other@student.guc.edu.eg', passwordHash,
    studentId: '64-10002', studentType: 'Advising', major: 'CS', currentSemester: 3, gpa: 2,
  });
  const normal = await Student.create({
    fullName: 'Normal', email: 'normal@student.guc.edu.eg', passwordHash,
    studentId: '64-10003', studentType: 'Normal', major: 'CS', currentSemester: 3, gpa: 2,
  });
  const course = (code, extra = {}) => ({
    code, name: `${code} name`, creditHours: 4, type: 'core',
    studyPlan: [{ major: 'CS', semester: 3 }], offeringSeasons: ['Winter'],
    createdBy: admin._id, ...extra,
  });
  const prerequisite = await Course.create(course('CSEN 102'));
  const [failed, passed, current, untouched] = await Course.create([
    course('CSEN 201', { prerequisites: [prerequisite._id] }),
    course('CSEN 202'),
    course('CSEN 301'),
    course('CSEN 401'),
  ]);
  await AcademicRecord.create([
    { studentId: student._id, courseId: failed._id, academicYear: '2024/2025', season: 'Winter', result: 'failed', grade: 'F' },
    { studentId: student._id, courseId: passed._id, academicYear: '2024/2025', season: 'Winter', result: 'failed', grade: 'F' },
    { studentId: student._id, courseId: passed._id, academicYear: '2024/2025', season: 'Makeup 1', result: 'passed', grade: 'C' },
    { studentId: student._id, courseId: current._id, academicYear: '2025/2026', season: 'Winter', result: 'current' },
  ]);
  const token = (actor) => jwt.sign({ id: actor._id }, process.env.JWT_SECRET);
  const request = async (path, actor = advisor) => {
    const response = await fetch(`${base}${path}`, { headers: actor ? { Cookie: `token=${token(actor)}` } : {} });
    return { status: response.status, body: await response.json() };
  };
  const path = `/api/academic-history/${student.studentId}`;

  assert.equal((await request(path, null)).status, 401);
  assert.equal((await request(path, admin)).status, 403);
  assert.equal((await request(path, normal)).status, 403);
  assert.equal((await request(path, outside)).status, 403);
  assert.equal((await request(path, other)).status, 403);
  assert.equal((await request(`/api/academic-history/${normal.studentId}`, coordinator)).status, 404);

  const history = await request(path, student);
  assert.equal(history.status, 200, JSON.stringify(history.body));
  assert.equal(history.body.student.advisor.fullName, 'Advisor');
  assert.equal(history.body.student.gpa, 2.4);
  assert.equal(history.body.student.completedHours, 80);
  assert.deepEqual(history.body.completed.map((item) => `${item.code} ${item.result}`), ['CSEN 201 failed', 'CSEN 202 failed', 'CSEN 202 passed']);
  assert.deepEqual(history.body.current.map((item) => item.code), ['CSEN 301']);
  assert.deepEqual(history.body.remaining.map((item) => item.code), ['CSEN 102', 'CSEN 201', 'CSEN 401']);
  assert.deepEqual(history.body.remaining.find((item) => item.code === 'CSEN 201').prerequisites.map((item) => item.code), ['CSEN 102']);
  assert.deepEqual(history.body.remaining.find((item) => item.code === 'CSEN 201').offeringSeasons, ['Winter']);
  assert.equal(history.body.transcripts[0].academicYear, '2025/2026');
  assert.deepEqual(history.body.transcripts[1].terms.map((term) => term.season), ['Winter', 'Makeup 1']);
  assert.equal((await request(path, coordinator)).status, 200);
});
