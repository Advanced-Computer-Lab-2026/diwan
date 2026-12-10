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
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';

// Sprint 3 GPA calculator: students project their GPA from expected grades
test('GPA calculator API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('gpa_calculator_test'));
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
  const getCalculator = (actor) => call('GET', '/api/gpa-calculator/me', actor);
  const preview = (actor, courses) => call('POST', '/api/gpa-calculator/me/preview', actor, { courses });

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({ fullName: 'Advisor', email: 'advisor@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const makeStudent = (n, extra) => Student.create({
    fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`, passwordHash,
    studentId: `64-${10000 + n}`, major: 'CS', ...extra,
  });
  // On probation (3.80) because of the GPA, and also advised for unattended courses
  const advising = await makeStudent(1, {
    studentType: 'Advising', currentSemester: 4, gpa: 3.8, completedHours: 96, advisingReasons: ['probation', 'unattendedCourses'],
  });
  // No academic record, like every seeded normal student
  const normal = await makeStudent(2, { studentType: 'Normal', currentSemester: 5, gpa: 3.65, completedHours: 100 });
  const noGpa = await makeStudent(3, { studentType: 'Normal', currentSemester: 3, gpa: null, completedHours: 30 });
  const firstTerm = await makeStudent(4, { studentType: 'Normal', currentSemester: 1, gpa: null, completedHours: 0 });
  const inactive = await makeStudent(5, { studentType: 'Normal', currentSemester: 5, gpa: 2, completedHours: 100, isActive: false });

  const course = (code, creditHours, major = 'CS', semester = 4) => Course.create({
    code, name: `${code} name`, creditHours, type: 'core',
    studyPlan: [{ major, semester }], offeringSeasons: ['Winter'], createdBy: admin._id,
  });
  const failed = await course('CSEN 401', 4);
  const passed = await course('CSEN 402', 4);
  const current = await course('CSEN 403', 4);
  const untaken = await course('CSEN 404', 6);
  const otherMajor = await course('DMET 401', 4, 'DMET');
  const later = await course('CSEN 601', 6, 'CS', 6);
  await AcademicRecord.create([
    { studentId: advising._id, courseId: failed._id, academicYear: '2025/2026', season: 'Winter', result: 'failed', grade: '5.0' },
    { studentId: advising._id, courseId: passed._id, academicYear: '2025/2026', season: 'Winter', result: 'passed', grade: '2.0' },
    { studentId: advising._id, courseId: current._id, academicYear: '2026/2027', season: 'Winter', result: 'current' },
  ]);
  const id = (doc) => String(doc._id);

  await t.test('logged-out users and staff are refused', async () => {
    assert.equal((await getCalculator(null)).status, 401);
    assert.equal((await preview(null, [{ courseId: id(untaken), grade: 1 }])).status, 401);
    for (const actor of [admin, coordinator, advisor]) {
      assert.equal((await getCalculator(actor)).status, 403);
      assert.equal((await preview(actor, [{ courseId: id(untaken), grade: 1 }])).status, 403);
    }
  });

  await t.test('an inactive student is refused', async () => {
    assert.equal((await getCalculator(inactive)).status, 401);
  });

  await t.test('an advising student sees their current, retake and new courses', async () => {
    const { status, body } = await getCalculator(advising);
    assert.equal(status, 200);
    assert.deepEqual(body.student, { studentId: '64-10001', studentType: 'Advising', currentSemester: 4, gpa: 3.8, completedHours: 96 });
    assert.deepEqual(body.courses.map(({ code, current: isCurrent, previousGrade }) => [code, isCurrent, previousGrade]), [
      ['CSEN 403', true, null],
      ['CSEN 401', false, 5],
      ['CSEN 404', false, null],
      ['CSEN 601', false, null],
    ]);
    assert.equal(body.grades.length, 12);
    assert.deepEqual(body.grades[2], { grade: 1.3, letter: 'A-' });
    assert.deepEqual(body.projection.current, { gpa: 3.8, standing: 'Probation', allowance: 23 });
  });

  await t.test('good grades take an advising student off probation but keep the other reasons', async () => {
    // Base hours 96 + 4 failed = 100. (3.8 * 100 - 5 * 4 + 1 * 4 + 1 * 4 + 1 * 6) / 110 = 3.40
    const { status, body } = await preview(advising, [
      { courseId: id(failed), grade: 1 },
      { courseId: id(current), grade: 1 },
      { courseId: id(untaken), grade: 1 },
    ]);
    assert.equal(status, 200);
    assert.deepEqual(body.projection.current, { gpa: 3.8, standing: 'Probation', allowance: 23 });
    assert.deepEqual(body.projection.projected, { gpa: 3.4, standing: 'Good', allowance: 30 });
    assert.equal(body.projection.nextSemester, 5);
    assert.deepEqual(body.projection.otherAdvisingReasons, ['unattendedCourses']);
  });

  await t.test('poor grades keep an advising student on probation', async () => {
    // (3.8 * 100 + 5 * 6) / 106 = 3.87
    const { body } = await preview(advising, [{ courseId: id(untaken), grade: 5 }]);
    assert.deepEqual(body.projection.projected, { gpa: 3.87, standing: 'Probation', allowance: 23 });
  });

  await t.test('a normal student without a record sees only courses from their current semester on and can fall onto probation', async () => {
    const { body: calculator } = await getCalculator(normal);
    assert.deepEqual(calculator.courses.map(({ code, previousGrade }) => [code, previousGrade]), [['CSEN 601', null]]);
    // Semester 4 courses count as passed, so they cannot be planned
    assert.equal((await preview(normal, [{ courseId: id(untaken), grade: 1 }])).status, 400);
    // (3.65 * 100 + 5 * 6) / 106 = 3.73
    const { status, body } = await preview(normal, [{ courseId: id(later), grade: 5 }]);
    assert.equal(status, 200);
    assert.deepEqual(body.projection.current, { gpa: 3.65, standing: 'Good', allowance: 30 });
    assert.deepEqual(body.projection.projected, { gpa: 3.73, standing: 'Probation', allowance: 23 });
    assert.deepEqual(body.projection.otherAdvisingReasons, []);
  });

  await t.test('a student without a recorded GPA cannot project it', async () => {
    const { status, body } = await getCalculator(noGpa);
    assert.equal(status, 200);
    assert.deepEqual(body.projection.current, { gpa: null, standing: null, allowance: null });
    const result = await preview(noGpa, [{ courseId: id(untaken), grade: 1 }]);
    assert.equal(result.status, 409);
    assert.match(result.body.message, /GPA has not been recorded/);
  });

  await t.test('a first-term student without completed hours gets the GPA of the expected grades', async () => {
    // (1.3 * 4 + 2.0 * 6) / 10 = 1.72
    const { status, body } = await preview(firstTerm, [{ courseId: id(failed), grade: 1.3 }, { courseId: id(untaken), grade: 2 }]);
    assert.equal(status, 200);
    assert.equal(body.projection.projected.gpa, 1.72);
    assert.equal(body.projection.projected.standing, 'Good');
  });

  await t.test('invalid grades and course lists are refused', async () => {
    for (const courses of [
      [],
      [{ courseId: id(untaken), grade: 1.5 }],
      [{ courseId: id(untaken), grade: 0.5 }],
      [{ courseId: 'not-an-id', grade: 1 }],
      [{ courseId: id(untaken) }],
      [{ courseId: id(untaken), grade: 1 }, { courseId: id(untaken), grade: 2 }],
    ]) {
      assert.equal((await preview(advising, courses)).status, 400, JSON.stringify(courses));
    }
    assert.equal((await call('POST', '/api/gpa-calculator/me/preview', advising, {})).status, 400);
  });

  await t.test('only the student\'s current and remaining courses can be planned', async () => {
    // Already passed, and another major's course
    for (const doc of [passed, otherMajor]) {
      const { status, body } = await preview(advising, [{ courseId: id(doc), grade: 1 }]);
      assert.equal(status, 400);
      assert.match(body.message, /current or remaining courses/);
    }
  });

  await t.test('another student\'s ID in the body is ignored', async () => {
    const { status, body } = await call('POST', '/api/gpa-calculator/me/preview', normal, {
      studentId: advising.studentId, courses: [{ courseId: id(later), grade: 1 }],
    });
    assert.equal(status, 200);
    assert.equal(body.projection.current.gpa, 3.65);
  });

  await t.test('previews at the same time give the same answer and save nothing', async () => {
    const before = await AcademicRecord.countDocuments();
    const selection = [{ courseId: id(failed), grade: 1 }];
    const results = await Promise.all([preview(advising, selection), preview(advising, selection), preview(advising, selection)]);
    assert.deepEqual(results.map(({ status }) => status), [200, 200, 200]);
    assert.equal(new Set(results.map(({ body }) => JSON.stringify(body))).size, 1);
    assert.equal(await AcademicRecord.countDocuments(), before);
    const stored = await Student.findById(advising._id).select('gpa completedHours advisingReasons').lean();
    assert.equal(stored.gpa, 3.8);
    assert.equal(stored.completedHours, 96);
    assert.deepEqual(stored.advisingReasons, ['probation', 'unattendedCourses']);
  });

  await t.test('a normal student sees scheduled courses as current before transcript records exist', async () => {
    const day = 86400000;
    const term = await AcademicTerm.create({
      season: 'Winter', academicYear: '2026/2027', createdBy: admin._id,
      termStart: new Date(Date.now() - 10 * day), teachingStart: new Date(Date.now() - day),
      teachingEnd: new Date(Date.now() + 20 * day), termEnd: new Date(Date.now() + 30 * day),
      advisingDeadline: new Date(), swapDeadline: new Date(),
    });
    const lecturer = await Instructor.create({ fullName: 'Nadia Samir', email: 'nadia.samir@guc.edu.eg' });
    const scheduled = await course('CSEN 501', 4, 'CS', 5);
    const offering = await CourseOffering.create({
      courseId: scheduled._id, termId: term._id, instructorIds: [lecturer._id],
      eligibleGroups: [{ major: 'CS', semester: 5 }], isPublished: true, createdBy: admin._id,
    });
    const slot = await Slot.create({
      offeringId: offering._id, type: 'Lecture', groupNumber: 1, maxCapacity: 20, assignedCount: 1,
      sessions: [{ day: 'Sunday', startTime: '10:00', endTime: '11:00', room: 'C1' }],
    });
    await StudentSchedule.create({ studentId: normal._id, termId: term._id, slotIds: [slot._id], status: 'Processed' });
    const weekly = await call('GET', '/api/schedules/me', normal);
    assert.equal(weekly.status, 200);
    assert.deepEqual(weekly.body.courses.map(({ code }) => code), [scheduled.code]);

    const calculator = await getCalculator(normal);
    assert.equal(calculator.status, 200);
    assert.deepEqual(calculator.body.courses.filter((item) => item.current).map(({ code }) => code), [scheduled.code]);
  });
});
