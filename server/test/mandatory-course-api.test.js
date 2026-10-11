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

test('mandatory course API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('mandatory_courses_test'));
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
  const outsideAdvisor = await Advisor.create(staff('Outside', 'outside@guc.edu.eg'));
  const makeStudent = (n, extra = {}) => ({
    fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`,
    passwordHash, studentId: `64-${10000 + n}`, studentType: 'Advising',
    major: 'CS', currentSemester: 4, ...extra,
  });
  const [student, empty, normal] = await Student.create([
    makeStudent(1), makeStudent(2), makeStudent(3, { studentType: 'Normal' }),
  ]);
  const courseData = (code, studyPlan = [{ major: 'CS', semester: 3 }]) => ({
    code, name: `${code} name`, creditHours: 3, type: 'core', studyPlan,
    offeringSeasons: ['Winter'], createdBy: admin._id,
  });
  const [failedCourse, unattendedCourse, passedCourse, deletedCourse] = await Course.create([
    courseData('CSEN 301', [{ major: 'CS', semester: 3 }]),
    courseData('CSEN 302', [{ major: 'CS', semester: 4 }]),
    courseData('CSEN 303'),
    courseData('CSEN 304'),
  ]);
  await AcademicRecord.create([
    { studentId: student._id, courseId: failedCourse._id, academicYear: '2025/2026', season: 'Spring', result: 'failed', grade: 'F' },
    { studentId: student._id, courseId: unattendedCourse._id, academicYear: '2025/2026', season: 'Spring', result: 'unattended' },
    { studentId: student._id, courseId: passedCourse._id, academicYear: '2025/2026', season: 'Spring', result: 'failed', grade: 'F' },
    { studentId: student._id, courseId: passedCourse._id, academicYear: '2025/2026', season: 'Summer', result: 'passed', grade: 'B' },
    { studentId: student._id, courseId: deletedCourse._id, academicYear: '2025/2026', season: 'Winter', result: 'failed', grade: 'F' },
  ]);
  await Course.deleteOne({ _id: deletedCourse._id });
  const token = (actor) => jwt.sign({ id: actor._id }, process.env.JWT_SECRET);
  const request = async (path, actor = admin) => {
    const response = await fetch(`${base}${path}`, {
      headers: actor ? { Cookie: `token=${token(actor)}` } : {},
    });
    return { status: response.status, body: await response.json() };
  };
  const path = `/api/mandatory-courses/students/${student.studentId}`;

  assert.equal((await request(path, null)).status, 401);
  assert.equal((await request(path, admin)).status, 403);
  assert.equal((await request(path, normal)).status, 403);
  assert.equal((await request(path, outsideAdvisor)).status, 403);
  const list = await request(path, advisor);
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.courses.map(({ course }) => course.code), ['CSEN 301', 'CSEN 302']);
  assert.equal(list.body.courses[0].plannedSemester, 3);
  assert.equal(list.body.courses[1].reason, 'unattended');
  assert.deepEqual(list.body.approvedRemovals, []);
  assert.equal((await request(path, coordinator)).status, 200);
  assert.deepEqual((await request(`/api/mandatory-courses/students/${empty.studentId}`, coordinator)).body.courses, []);
  assert.equal((await request('/api/mandatory-courses/students/not-an-id', coordinator)).status, 400);
  assert.equal((await request('/api/mandatory-courses/students/64-99999', coordinator)).status, 404);
  assert.equal((await request(`/api/mandatory-courses/students/${normal.studentId}`, coordinator)).status, 404);
});
