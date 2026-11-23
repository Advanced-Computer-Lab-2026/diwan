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
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';

// Req 59: derived advising details
test('advising details API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('advising_details_test'));
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, actor) => {
    const response = await fetch(`${base}${path}`, {
      headers: actor ? {
        Cookie: `token=${jwt.sign({ id: String(actor._id) }, process.env.JWT_SECRET)}`,
      } : {},
    });
    return { status: response.status, body: await response.json() };
  };

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({
    fullName: 'Active Advisor', email: 'active@guc.edu.eg', passwordHash, inAdvisingSystem: true,
  });
  const removedAdvisor = await Advisor.create({
    fullName: 'Removed Advisor', email: 'removed@guc.edu.eg', passwordHash, inAdvisingSystem: false,
  });
  const student = await Student.create({
    fullName: 'Eligible Student', email: 'eligible@student.guc.edu.eg', passwordHash,
    studentId: '64-12345', studentType: 'Advising', major: 'CS', currentSemester: 5,
    gpa: 2.1, advisingReasons: ['failedCourses'], advisorId: advisor._id,
  });
  const probation = await Student.create({
    fullName: 'Probation Student', email: 'probation@student.guc.edu.eg', passwordHash,
    studentId: '64-23456', studentType: 'Advising', major: 'DMET', currentSemester: 5,
    gpa: 4.0, advisingReasons: ['probation'], advisorId: advisor._id,
  });
  const notEligible = await Student.create({
    fullName: 'Incomplete Student', email: 'incomplete@student.guc.edu.eg', passwordHash,
    studentId: '64-34567', studentType: 'Advising', major: 'CS', currentSemester: 7,
    gpa: 2.0, advisingReasons: ['undeclaredMajor'], advisorId: advisor._id,
  });
  const normal = await Student.create({
    fullName: 'Normal Student', email: 'normal@student.guc.edu.eg', passwordHash,
    studentId: '64-45678', studentType: 'Normal', major: 'CS', currentSemester: 5, gpa: 2.0,
  });

  const term = await AcademicTerm.create({
    season: 'Spring',
    academicYear: '2026/2027',
    termStart: new Date(Date.now() - 86400000),
    termEnd: new Date(Date.now() + 120 * 86400000),
    teachingStart: new Date(Date.now() - 86400000),
    teachingEnd: new Date(Date.now() + 100 * 86400000),
    advisingDeadline: new Date(Date.now() + 10 * 86400000),
    swapDeadline: new Date(Date.now() + 20 * 86400000),
    createdBy: admin._id,
  });

  const englishCodes = ['AS 102', 'SM 101', 'CPS 402', 'RPW 401'];
  const courses = [];
  for (let index = 0; index < 10; index += 1) {
    const code = index < 4 ? englishCodes[index] : `CSEN ${400 + index}`;
    courses.push(await Course.create({
      code,
      name: `Course ${code}`,
      creditHours: 3,
      type: 'core',
      studyPlan: [{ major: 'CS', semester: index < 6 ? index + 1 : 7 }],
      offeringSeasons: ['Spring'],
      createdBy: admin._id,
    }));
  }
  for (const course of courses) {
    await AcademicRecord.create({
      studentId: student._id,
      courseId: course._id,
      academicYear: '2025/2026',
      season: 'Spring',
      result: 'passed',
      grade: '2.0',
    });
  }
  await AcademicRecord.create({
    studentId: notEligible._id,
    courseId: courses[0]._id,
    academicYear: '2025/2026',
    season: 'Spring',
    result: 'passed',
    grade: '2.0',
  });

  await t.test('advisor, coordinator and administrator are allowed', async () => {
    for (const actor of [advisor, coordinator, admin]) {
      const result = await call(`/api/advising-schedules/${student.studentId}/details`, actor);
      assert.equal(result.status, 200);
      assert.equal(result.body.student.studentId, student.studentId);
      assert.equal(result.body.creditHours, 30);
      assert.equal(result.body.scheduleStatus, 'Not Started');
      assert.equal(result.body.bachelorEligibility.eligible, true);
    }
  });

  await t.test('removed advisors, other roles and anonymous users are refused', async () => {
    assert.equal((await call(`/api/advising-schedules/${student.studentId}/details`, removedAdvisor)).status, 403);
    assert.equal((await call(`/api/advising-schedules/${student.studentId}/details`, student)).status, 403);
    assert.equal((await call(`/api/advising-schedules/${student.studentId}/details`)).status, 401);
  });

  await t.test('probation lowers the allowance', async () => {
    const result = await call(`/api/advising-schedules/${probation.studentId}/details`, coordinator);
    assert.equal(result.status, 200);
    assert.equal(result.body.creditHours, 23);
  });

  await t.test('each schedule status is returned from the open advising term', async () => {
    for (const scheduleStatus of ['Draft', 'Ready for Student Review', 'Processed']) {
      await StudentSchedule.deleteMany({ studentId: student._id, termId: term._id });
      await StudentSchedule.create({
        studentId: student._id,
        termId: term._id,
        status: scheduleStatus,
      });
      const result = await call(`/api/advising-schedules/${student.studentId}/details`, coordinator);
      assert.equal(result.status, 200);
      assert.equal(result.body.scheduleStatus, scheduleStatus);
    }
  });

  await t.test('the schedule status is calculated from the workflow, not only the stored status (Req 59)', async () => {
    await StudentSchedule.deleteMany({ studentId: student._id, termId: term._id });
    await StudentSchedule.create({ studentId: student._id, termId: term._id, status: 'Draft' });
    const details = () => call(`/api/advising-schedules/${student.studentId}/details`, coordinator);
    // A reopened schedule is stored as Draft, but its status is Reopened until it is marked ready again
    await StudentWorkflowEvent.create({ studentId: student._id, termId: term._id, scope: 'scheduleLifecycle', state: 'Reopened' });
    assert.equal((await details()).body.scheduleStatus, 'Reopened');
    // The status belongs to the term being advised, which the response names
    assert.deepEqual((await details()).body.scheduleTerm, { season: term.season, academicYear: term.academicYear });
    // A pending approval wins over the reopened draft once the draft is ready again
    await StudentWorkflowEvent.create({ studentId: student._id, termId: term._id, scope: 'validation', state: 'Valid' });
    await StudentSchedule.updateOne({ studentId: student._id, termId: term._id }, { $set: { status: 'Ready for Student Review' } });
    await StudentWorkflowEvent.create({ studentId: student._id, termId: term._id, scope: 'approval', state: 'Pending', referenceId: 'extra-1' });
    assert.equal((await details()).body.scheduleStatus, 'Pending Approval');
    await StudentWorkflowEvent.deleteMany({ studentId: student._id });
  });

  await t.test('bachelor eligibility is eligible or not eligible', async () => {
    const eligible = await call(`/api/advising-schedules/${student.studentId}/details`, coordinator);
    const ineligible = await call(`/api/advising-schedules/${notEligible.studentId}/details`, coordinator);
    assert.equal(eligible.body.bachelorEligibility.eligible, true);
    assert.equal(ineligible.body.bachelorEligibility.eligible, false);
  });

  await t.test('normal, unknown and malformed student IDs return 404 or 400', async () => {
    assert.equal((await call(`/api/advising-schedules/${normal.studentId}/details`, coordinator)).status, 404);
    assert.equal((await call('/api/advising-schedules/99-99999/details', coordinator)).status, 404);
    assert.equal((await call('/api/advising-schedules/not-an-id/details', coordinator)).status, 400);
  });
});
