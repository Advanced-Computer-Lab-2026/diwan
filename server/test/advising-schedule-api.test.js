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

// Req 62-63: open a draft schedule and choose its mandatory courses
test('advising schedule API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('advising_schedule_test'));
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

  await StudentSchedule.init();
  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({ fullName: 'Assigned', email: 'assigned@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const otherAdvisor = await Advisor.create({ fullName: 'Other', email: 'other@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const removedAdvisor = await Advisor.create({ fullName: 'Removed', email: 'removed@guc.edu.eg', passwordHash, inAdvisingSystem: false });
  const makeStudent = (n, extra = {}) => Student.create({
    fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`, passwordHash,
    studentId: `64-${10000 + n}`, studentType: 'Advising', major: 'CS', currentSemester: 7, gpa: 2, advisorId: advisor._id, ...extra,
  });
  const student = await makeStudent(1);
  const probation = await makeStudent(2, { gpa: 4 });
  const normal = await makeStudent(3, { studentType: 'Normal' });
  const clean = await makeStudent(4);
  const raced = await makeStudent(5);

  const day = 86400000;
  const term = await AcademicTerm.create({
    season: 'Spring', academicYear: '2026/2027', termStart: new Date(Date.now() + 30 * day), termEnd: new Date(Date.now() + 150 * day),
    teachingStart: new Date(Date.now() + 30 * day), teachingEnd: new Date(Date.now() + 130 * day),
    advisingDeadline: new Date(Date.now() + 10 * day), swapDeadline: new Date(Date.now() + 20 * day), createdBy: admin._id,
  });
  const instructor = await Instructor.create({ fullName: 'Dr. Test', email: 'instructor@guc.edu.eg' });
  const makeCourse = (code, creditHours) => Course.create({
    code, name: `Course ${code}`, creditHours, type: 'core', studyPlan: [{ major: 'CS', semester: 4 }], offeringSeasons: ['Spring'], createdBy: admin._id,
  });
  const offer = (course, isPublished = true) => CourseOffering.create({
    courseId: course._id, termId: term._id, instructorIds: [instructor._id], eligibleGroups: [{ major: 'CS', semester: 4 }], isPublished, createdBy: admin._id,
  });
  const small = await makeCourse('CSEN 401', 4);
  const large = await makeCourse('CSEN 402', 18);
  const larger = await makeCourse('CSEN 403', 12);
  const unpublished = await makeCourse('CSEN 404', 4);
  const notOffered = await makeCourse('CSEN 405', 4);
  const passed = await makeCourse('CSEN 406', 4);
  const other = await makeCourse('CSEN 407', 4);
  const smallOffering = await offer(small);
  await offer(large);
  await offer(larger);
  await offer(unpublished, false);
  const fail = (owner, course) => AcademicRecord.create({
    studentId: owner._id, courseId: course._id, academicYear: '2024/2025', season: 'Spring', result: 'failed', grade: '5.0',
  });
  for (const course of [small, large, larger, unpublished, notOffered]) await fail(student, course);
  await fail(student, passed);
  await AcademicRecord.create({ studentId: student._id, courseId: passed._id, academicYear: '2025/2026', season: 'Spring', result: 'passed', grade: '2.0' });
  await fail(probation, large);
  await fail(raced, small);

  const path = `/api/advising-schedules/${student.studentId}`;
  const select = (actor, courses, owner = student) => call('PATCH', `/api/advising-schedules/${owner.studentId}/mandatory-courses`, actor, { courseIds: courses.map((course) => String(course._id)) });

  await t.test('only logged-in staff in the advising system may use it', async () => {
    assert.equal((await call('GET', path)).status, 401);
    assert.equal((await call('GET', path, student)).status, 403);
    assert.equal((await call('GET', path, admin)).status, 403);
    assert.equal((await call('GET', path, removedAdvisor)).status, 403);
  });

  await t.test('an advisor acts only on assigned students; a Coordinator on all', async () => {
    assert.equal((await call('GET', path, otherAdvisor)).status, 403);
    assert.equal((await call('POST', '/api/advising-schedules', otherAdvisor, { studentId: student.studentId })).status, 403);
    assert.equal((await select(otherAdvisor, [small])).status, 403);
    assert.equal((await call('GET', path, advisor)).status, 200);
    assert.equal((await call('GET', path, coordinator)).status, 200);
  });

  await t.test('a normal student or unknown student has no draft', async () => {
    assert.equal((await call('POST', '/api/advising-schedules', coordinator, { studentId: normal.studentId })).status, 404);
    assert.equal((await call('GET', '/api/advising-schedules/99-99999', coordinator)).status, 404);
    assert.equal((await call('GET', '/api/advising-schedules/not-an-id', coordinator)).status, 400);
  });

  await t.test('courses cannot be selected before a draft exists', async () => {
    assert.equal((await select(advisor, [small])).status, 409);
  });

  await t.test('a draft opens without any scheduling preferences', async () => {
    const created = await call('POST', '/api/advising-schedules', advisor, { studentId: student.studentId });
    assert.equal(created.status, 201);
    assert.equal(created.body.advisingSchedule.schedule.status, 'Draft');
    assert.equal(created.body.advisingSchedule.term.id, String(term._id));
    assert.equal(created.body.advisingSchedule.creditHours.allowed, 28);
    assert.equal((await call('POST', '/api/advising-schedules', advisor, { studentId: student.studentId })).status, 409);
  });

  await t.test('two creates at once: only one succeeds', async () => {
    const results = await Promise.all([1, 2].map(() => call('POST', '/api/advising-schedules', coordinator, { studentId: clean.studentId })));
    assert.deepEqual(results.map(({ status }) => status).sort(), [201, 409]);
    assert.equal(await StudentSchedule.countDocuments({ studentId: clean._id }), 1);
  });

  await t.test('the view lists mandatory courses and whether each is offered', async () => {
    const { body } = await call('GET', path, advisor);
    const byCode = new Map(body.advisingSchedule.mandatoryCourses.map((item) => [item.course.code, item]));
    assert.equal(byCode.get('CSEN 401').isOffered, true);
    assert.equal(byCode.get('CSEN 404').isOffered, false);
    assert.equal(byCode.get('CSEN 405').isOffered, false);
    assert.equal(byCode.has('CSEN 406'), false);
  });

  await t.test('only offered mandatory courses within the allowance can be selected', async () => {
    assert.equal((await select(advisor, [other])).status, 409);
    assert.equal((await select(advisor, [unpublished])).status, 409);
    assert.equal((await select(advisor, [notOffered])).status, 409);
    assert.match((await select(advisor, [large, larger])).body.message, /need 30 credit hours/);
    assert.equal((await call('PATCH', `${path}/mandatory-courses`, advisor, { courseIds: ['bad'] })).status, 400);
  });

  await t.test('selected courses use the allowance', async () => {
    const saved = await select(advisor, [small, large]);
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body.advisingSchedule.creditHours, { allowed: 28, selected: 22, remaining: 6 });
    assert.equal(saved.body.advisingSchedule.mandatoryCourses.find(({ course }) => course.code === 'CSEN 401').isSelected, true);
  });

  await t.test('probation lowers the allowance', async () => {
    await call('POST', '/api/advising-schedules', coordinator, { studentId: probation.studentId });
    const saved = await select(coordinator, [large], probation);
    assert.equal(saved.status, 200);
    assert.equal(saved.body.advisingSchedule.creditHours.allowed, 21);
  });

  await t.test('other courses in the draft are kept', async () => {
    await StudentSchedule.updateOne({ studentId: student._id }, { $push: { courseIds: other._id } });
    const saved = await select(advisor, [small]);
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body.advisingSchedule.schedule.courseIds.sort(), [String(small._id), String(other._id)].sort());
  });

  await t.test('a course with an assigned slot cannot be unselected', async () => {
    const slot = await Slot.create({
      offeringId: smallOffering._id, type: 'Lecture', groupNumber: 1, maxCapacity: 10,
      sessions: [{ day: 'Sunday', startTime: '08:15', endTime: '09:45', room: 'H1' }],
    });
    await StudentSchedule.updateOne({ studentId: student._id }, { $set: { slotIds: [slot._id] } });
    assert.equal((await select(advisor, [])).status, 409);
    await StudentSchedule.updateOne({ studentId: student._id }, { $set: { slotIds: [] } });
  });

  await t.test('two saves at once: the second cannot overwrite the first', async () => {
    await call('POST', '/api/advising-schedules', coordinator, { studentId: raced.studentId });
    let refused = 0;
    for (let round = 0; round < 10; round += 1) {
      const results = await Promise.all([select(coordinator, [small], raced), select(advisor, [], raced)]);
      const statuses = results.map(({ status }) => status);
      assert.ok(statuses.every((status) => [200, 409].includes(status)));
      if (statuses.includes(409)) refused += 1;
    }
    assert.ok(refused > 0, 'no save was ever refused, so the overwrite protection is not working');
  });

  await t.test('only a draft can be edited', async () => {
    await StudentSchedule.updateOne({ studentId: student._id }, { $set: { status: 'Processed' } });
    assert.equal((await select(advisor, [small])).status, 409);
    await StudentSchedule.updateOne({ studentId: student._id }, { $set: { status: 'Draft' } });
  });

  await t.test('advising stays open on the deadline day itself (Cairo)', async () => {
    const lastDay = await makeStudent(6);
    // One second ago: already "past" as a timestamp, but still today's date in Cairo
    await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: new Date(Date.now() - 1000) } });
    const created = await call('POST', '/api/advising-schedules', coordinator, { studentId: lastDay.studentId });
    assert.equal(created.status, 201);
  });

  await t.test('everything is refused after the advising deadline day', async () => {
    await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: new Date(Date.now() - 2 * day) } });
    assert.equal((await call('POST', '/api/advising-schedules', coordinator, { studentId: raced.studentId })).status, 409);
    assert.equal((await select(advisor, [small])).status, 409);
    const view = await call('GET', path, advisor);
    assert.equal(view.status, 200);
    assert.equal(view.body.advisingSchedule.term, null);
  });
});
