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
import ExtraHoursRequest from '../models/extra-hours-request.js';
import Instructor from '../models/instructor.js';
import MandatoryCourseRemoval from '../models/mandatory-course-removal.js';
import Notification from '../models/notification.js';
import Slot from '../models/slot.js';
import SlotChangeRequest from '../models/slot-change-request.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';

// Req 79-82: validate an advising draft, mark it ready for review, process it and reopen it
test('advising schedule lifecycle API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('advising_schedule_lifecycle_test'));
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

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator Mona', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({ fullName: 'Advisor Rania', email: 'assigned@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const otherAdvisor = await Advisor.create({ fullName: 'Other', email: 'other@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const removedAdvisor = await Advisor.create({ fullName: 'Removed', email: 'removed@guc.edu.eg', passwordHash, inAdvisingSystem: false });

  const day = 86400000;
  const term = await AcademicTerm.create({
    season: 'Spring', academicYear: '2026/2027', termStart: new Date(Date.now() + 30 * day), termEnd: new Date(Date.now() + 150 * day),
    teachingStart: new Date(Date.now() + 30 * day), teachingEnd: new Date(Date.now() + 130 * day),
    advisingDeadline: new Date(Date.now() + 10 * day), swapDeadline: new Date(Date.now() + 20 * day), createdBy: admin._id,
  });
  const instructor = await Instructor.create({ fullName: 'Dr. Test', email: 'instructor@guc.edu.eg' });
  const makeCourse = (code, hours, extra = {}) => Course.create({
    code, name: `Course ${code}`, creditHours: 4, lectureHours: 2, tutorialHours: 0, labHours: 0, type: 'core',
    studyPlan: [{ major: 'CS', semester: 4 }], offeringSeasons: ['Spring'], createdBy: admin._id, ...hours, ...extra,
  });
  const csen301 = await makeCourse('CSEN 301', {}, { studyPlan: [{ major: 'CS', semester: 3 }], offeringSeasons: ['Winter'] });
  const csen401 = await makeCourse('CSEN 401', { labHours: 2 }, { prerequisites: [csen301._id] });
  const math401 = await makeCourse('MATH 401', { tutorialHours: 2 });
  const offer = (course) => CourseOffering.create({
    courseId: course._id, termId: term._id, instructorIds: [instructor._id], eligibleGroups: [{ major: 'CS', semester: 4 }], isPublished: true, createdBy: admin._id,
  });
  const [o401, o402] = [await offer(csen401), await offer(math401)];
  const slot = (offering, type, groupNumber, day, startTime, extra = {}) => Slot.create({
    offeringId: offering._id, type, groupNumber, lectureGroup: type === 'Lecture' ? null : 1, maxCapacity: 30,
    sessions: [{ day, startTime, endTime: `${String(Number(startTime.slice(0, 2)) + 1).padStart(2, '0')}:30`, room: 'C7.01' }], ...extra,
  });
  const lecture401 = await slot(o401, 'Lecture', 1, 'Sunday', '08:15');
  const lab401 = await slot(o401, 'Lab', 1, 'Monday', '10:00');
  const clashingLab = await slot(o401, 'Lab', 2, 'Sunday', '08:15');
  const lecture402 = await slot(o402, 'Lecture', 1, 'Saturday', '08:15');
  const tutorial402 = await slot(o402, 'Tutorial', 1, 'Tuesday', '10:00');
  const fullTutorial = await slot(o402, 'Tutorial', 2, 'Wednesday', '10:00', { maxCapacity: 1 });
  // Over capacity can only come from bad data, so it is written past the model's checks
  await Slot.collection.updateOne({ _id: fullTutorial._id }, { $set: { assignedCount: 2 } });
  const completeSlots = [lecture401, lab401, lecture402, tutorial402];

  let n = 0;
  const makeStudent = async ({ courses = [csen401, math401], slots = completeSlots, status = 'Draft', passed = true, extra = {} } = {}) => {
    n += 1;
    const student = await Student.create({
      fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`, passwordHash, studentId: `64-${30000 + n}`,
      studentType: 'Advising', major: 'CS', currentSemester: 4, gpa: 2, advisorId: advisor._id, ...extra,
    });
    if (passed) {
      await AcademicRecord.create({ studentId: student._id, courseId: csen301._id, academicYear: '2025/2026', season: 'Winter', result: 'passed', grade: '2.0' });
    }
    await StudentSchedule.create({ studentId: student._id, termId: term._id, courseIds: courses.map((c) => c._id), slotIds: slots.map((s) => s._id), status });
    return student;
  };
  const path = (student, action = 'lifecycle') => `/api/advising-schedules/${student.studentId}/${action}`;
  const statusOf = async (student) => (await StudentSchedule.findOne({ studentId: student._id }).lean()).status;
  const block = (Model, student, fields) => Model.collection.insertOne({
    studentId: student._id, termId: term._id, createdAt: new Date(),
    ...(Model === ExtraHoursRequest && { courses: [{ courseId: math401._id, creditHours: 4, isRepeated: false, pricePerHour: 800 }] }),
    ...fields,
  });

  await t.test('only logged-in staff in the advising system, and an advisor only for assigned students', async () => {
    const student = await makeStudent();
    assert.equal((await call('GET', path(student))).status, 401);
    assert.equal((await call('GET', path(student), student)).status, 403);
    assert.equal((await call('GET', path(student), admin)).status, 403);
    assert.equal((await call('GET', path(student), removedAdvisor)).status, 403);
    assert.equal((await call('GET', path(student), otherAdvisor)).status, 403);
    assert.equal((await call('PATCH', path(student, 'ready'), otherAdvisor)).status, 403);
    assert.equal((await call('GET', path(student), advisor)).status, 200);
    assert.equal((await call('GET', path(student), coordinator)).status, 200);
    assert.equal((await call('GET', '/api/advising-schedules/64-99999/lifecycle', coordinator)).status, 404);
    assert.equal((await call('GET', '/api/advising-schedules/bad/lifecycle', coordinator)).status, 400);
  });

  await t.test('a student without a schedule this term has nothing to validate', async () => {
    const student = await Student.create({
      fullName: 'No Draft', email: 'nodraft@student.guc.edu.eg', passwordHash, studentId: '64-39999',
      studentType: 'Advising', major: 'CS', currentSemester: 4, gpa: 2, advisorId: advisor._id,
    });
    assert.equal((await call('GET', path(student), advisor)).status, 404);
  });

  await t.test('Req 79: a complete draft has no issues and can be marked ready', async () => {
    const student = await makeStudent();
    const { status, body } = await call('GET', path(student), advisor);
    assert.equal(status, 200);
    assert.deepEqual(body.lifecycle.issues, []);
    assert.equal(body.lifecycle.status, 'Draft');
    assert.equal(body.lifecycle.canMarkReady, true);
    assert.equal(body.lifecycle.canProcess, false);
    assert.equal(body.lifecycle.canReopen, false);
  });

  await t.test('Req 79: every kind of validation issue is listed', async () => {
    const student = await makeStudent({ slots: [lecture401, clashingLab, lecture402, fullTutorial], passed: false });
    await AcademicRecord.create({ studentId: student._id, courseId: csen401._id, academicYear: '2025/2026', season: 'Spring', result: 'failed', grade: '5.0' });
    const extraCourse = await makeCourse('CSEN 499', {}, { creditHours: 30 });
    await StudentSchedule.updateOne({ studentId: student._id }, { $push: { courseIds: extraCourse._id } });
    const { body } = await call('GET', path(student), coordinator);
    const categories = [...new Set(body.lifecycle.issues.map((issue) => issue.category))];
    assert.deepEqual(categories, ['Prerequisite', 'Unpublished offering', 'Clash', 'Capacity', 'Credit hours']);
    const text = body.lifecycle.issues.map((issue) => issue.message).join('\n');
    assert.match(text, /CSEN 401 needs CSEN 301 passed first/);
    assert.match(text, /CSEN 401 Lecture 1 and CSEN 401 Lab 2 both meet on Sunday/);
    assert.match(text, /MATH 401 Tutorial 2 has 2 students but only 1 seat(?!s)/);
    assert.match(text, /CSEN 499 has no offering in this term/);
    assert.match(text, /38 credit hours but the student may take 34/);
    assert.equal(body.lifecycle.canMarkReady, false);
    assert.equal(body.lifecycle.blockingCount, body.lifecycle.issues.length);
  });

  await t.test('Req 79: missing mandatory courses and missing slots are listed', async () => {
    const mandatory = await makeCourse('MATH 402', {});
    await offer(mandatory);
    const student = await makeStudent({ slots: [lecture401, lecture402] });
    await AcademicRecord.create({ studentId: student._id, courseId: mandatory._id, academicYear: '2025/2026', season: 'Spring', result: 'unattended' });
    const text = (await call('GET', path(student), advisor)).body.lifecycle.issues.map((issue) => `${issue.category}: ${issue.message}`);
    assert.deepEqual(text, [
      'Mandatory course: MATH 402 is a mandatory course and is offered this term, but it is not in the draft',
      'Missing slot: CSEN 401 has no lab group assigned',
      'Missing slot: MATH 401 has no tutorial group assigned',
    ]);
  });

  await t.test('Req 80: a draft with blocking issues cannot be marked ready', async () => {
    const student = await makeStudent({ slots: [lecture401, lecture402] });
    const result = await call('PATCH', path(student, 'ready'), advisor);
    assert.equal(result.status, 409);
    assert.equal(result.body.code, 'VALIDATION_ISSUES');
    assert.equal(result.body.details.length, 2);
    assert.equal(await statusOf(student), 'Draft');
  });

  await t.test('Req 80: a valid draft becomes Ready for Student Review, visible read-only to the student', async () => {
    const student = await makeStudent();
    assert.equal((await call('GET', `/api/schedules/me?termId=${term._id}`, student)).status, 404);
    const result = await call('PATCH', path(student, 'ready'), advisor);
    assert.equal(result.status, 200);
    assert.equal(result.body.lifecycle.status, 'Ready for Student Review');
    assert.equal(result.body.lifecycle.canProcess, true);
    assert.equal(await statusOf(student), 'Ready for Student Review');
    const mine = await call('GET', `/api/schedules/me?termId=${term._id}`, student);
    assert.equal(mine.status, 200);
    assert.equal(mine.body.canDownload, false);
    assert.equal(await StudentWorkflowEvent.countDocuments({ studentId: student._id, scope: 'validation', state: 'Valid' }), 1);
    assert.ok(await Notification.exists({ userId: student._id, message: /ready for your review/ }));
    assert.equal((await call('PATCH', path(student, 'ready'), advisor)).status, 409);
  });

  await t.test('Req 80: two Ready clicks at once succeed only once', async () => {
    const student = await makeStudent();
    const results = await Promise.all([call('PATCH', path(student, 'ready'), advisor), call('PATCH', path(student, 'ready'), coordinator)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  });

  await t.test('Req 81: only a schedule marked Ready for Student Review can be processed', async () => {
    const student = await makeStudent();
    const result = await call('PATCH', path(student, 'process'), advisor);
    assert.equal(result.status, 409);
    assert.match(result.body.message, /Mark the schedule Ready for Student Review/);
  });

  await t.test('Req 81: pending slot changes, approvals and payment choices block processing', async () => {
    const student = await makeStudent({ status: 'Ready for Student Review' });
    const cases = [
      [SlotChangeRequest, { status: 'Pending' }, /1 slot-change request still pending/],
      [ExtraHoursRequest, { status: 'Pending' }, /waiting for Coordinator approval/],
      [MandatoryCourseRemoval, { status: 'Pending' }, /waiting for Coordinator approval/],
      [ExtraHoursRequest, { status: 'Approved', settlementStatus: 'Awaiting Payment Choice' }, /payment choice/],
      [ExtraHoursRequest, { status: 'Approved', settlementStatus: 'Failed' }, /payment choice/],
    ];
    for (const [Model, fields, message] of cases) {
      const { insertedId } = await block(Model, student, fields);
      const lifecycle = (await call('GET', path(student), advisor)).body.lifecycle;
      assert.equal(lifecycle.canProcess, false);
      assert.match(lifecycle.processBlockers.join('\n'), message);
      const result = await call('PATCH', path(student, 'process'), advisor);
      assert.equal(result.status, 409);
      assert.equal(result.body.code, 'PROCESS_BLOCKED');
      assert.match(result.body.message, message);
      await Model.collection.deleteOne({ _id: insertedId });
    }
    // Resolved items do not block
    await block(SlotChangeRequest, student, { status: 'Approved' });
    await block(ExtraHoursRequest, student, { status: 'Approved', settlementStatus: 'Paid' });
    await block(MandatoryCourseRemoval, student, { status: 'Rejected' });
    assert.equal((await call('GET', path(student), advisor)).body.lifecycle.canProcess, true);
  });

  await t.test('Req 81: processing revalidates the schedule right before finalizing', async () => {
    const student = await makeStudent({ status: 'Ready for Student Review' });
    await CourseOffering.updateOne({ _id: o402._id }, { $set: { isPublished: false } });
    try {
      const result = await call('PATCH', path(student, 'process'), advisor);
      assert.equal(result.status, 409);
      assert.equal(result.body.code, 'VALIDATION_ISSUES');
      assert.match(result.body.details[0].message, /MATH 401 is not published/);
    } finally {
      await CourseOffering.updateOne({ _id: o402._id }, { $set: { isPublished: true } });
    }
    assert.equal(await statusOf(student), 'Ready for Student Review');
  });

  await t.test('Req 81: processing finalizes once, then the student can download and cannot request slot changes', async () => {
    const student = await makeStudent({ status: 'Ready for Student Review' });
    const results = await Promise.all([call('PATCH', path(student, 'process'), advisor), call('PATCH', path(student, 'process'), coordinator)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    assert.equal(await statusOf(student), 'Processed');
    const mine = await call('GET', `/api/schedules/me?termId=${term._id}`, student);
    assert.equal(mine.body.canDownload, true);
    assert.ok(await Notification.exists({ userId: student._id, message: /was processed and is now final/ }));
    const slotChange = await call('POST', '/api/slot-change-requests/me', student, { courseId: String(math401._id), componentType: 'Tutorial', currentSlotId: String(tutorial402._id) });
    assert.notEqual(slotChange.status, 201);
    const lifecycle = (await call('GET', path(student), advisor)).body.lifecycle;
    assert.equal(lifecycle.canReopen, true);
    assert.equal(lifecycle.canProcess, false);
    assert.equal((await call('PATCH', path(student, 'ready'), advisor)).status, 409);
  });

  await t.test('Req 82: reopening needs a reason and a processed schedule', async () => {
    const draft = await makeStudent();
    assert.equal((await call('PATCH', path(draft, 'reopen'), advisor, { reason: 'Room changed for a lab' })).status, 409);
    const processed = await makeStudent({ status: 'Processed' });
    assert.equal((await call('PATCH', path(processed, 'reopen'), advisor)).status, 400);
    assert.equal((await call('PATCH', path(processed, 'reopen'), advisor, {})).status, 400);
    assert.equal((await call('PATCH', path(processed, 'reopen'), advisor, { reason: '   ' })).status, 400);
    assert.equal((await call('PATCH', path(processed, 'reopen'), advisor, { reason: 'abc' })).status, 400);
    assert.equal((await call('PATCH', path(processed, 'reopen'), advisor, { reason: 'x'.repeat(501) })).status, 400);
    assert.equal(await statusOf(processed), 'Processed');
  });

  await t.test('Req 82: reopening returns the schedule to Draft, hides it, and keeps the reason history', async () => {
    const student = await makeStudent({ status: 'Processed' });
    const results = await Promise.all([
      call('PATCH', path(student, 'reopen'), advisor, { reason: 'The lab group moved to another day' }),
      call('PATCH', path(student, 'reopen'), coordinator, { reason: 'Second click' }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    const { lifecycle } = results.find((r) => r.status === 200).body;
    assert.equal(lifecycle.status, 'Draft');
    assert.equal(lifecycle.reopenHistory.length, 1);
    assert.ok(['The lab group moved to another day', 'Second click'].includes(lifecycle.reopenHistory[0].reason));
    assert.ok(['Advisor Rania', 'Coordinator Mona'].includes(lifecycle.reopenHistory[0].reopenedBy));
    assert.equal(await statusOf(student), 'Draft');
    assert.equal((await call('GET', `/api/schedules/me?termId=${term._id}`, student)).status, 404);
    assert.equal(await StudentWorkflowEvent.countDocuments({ studentId: student._id, scope: 'scheduleLifecycle', state: 'Reopened' }), 1);
    assert.ok(await Notification.exists({ userId: student._id, message: /reopened for changes/ }));

    // The full cycle can run again, and every reopening is kept
    assert.equal((await call('PATCH', path(student, 'ready'), advisor)).status, 200);
    assert.equal((await call('PATCH', path(student, 'process'), advisor)).status, 200);
    const again = await call('PATCH', path(student, 'reopen'), advisor, { reason: 'Another change was needed' });
    assert.equal(again.body.lifecycle.reopenHistory.length, 2);
    assert.equal(again.body.lifecycle.reopenHistory[0].reason, 'Another change was needed');
  });

  await t.test('Req 123: processing and reopening are recorded automatically in the schedule activity history', async () => {
    const student = await makeStudent({ status: 'Ready for Student Review' });
    assert.equal((await call('PATCH', path(student, 'process'), advisor)).status, 200);
    assert.equal((await call('PATCH', path(student, 'reopen'), coordinator, { reason: 'A tutorial moved rooms' })).status, 200);
    assert.equal((await call('PATCH', path(student, 'ready'), advisor)).status, 200);
    assert.equal((await call('PATCH', path(student, 'process'), coordinator)).status, 200);
    // A refused action records nothing
    assert.equal((await call('PATCH', path(student, 'process'), advisor)).status, 409);
    const history = await call('GET', `/api/schedule-activity/students/${student.studentId}`, coordinator);
    assert.equal(history.status, 200);
    // Newest first: each processing gets the next schedule version; a reopening keeps the version and its reason
    assert.deepEqual(history.body.items.map(({ action, scheduleVersion, staff, reason }) => [action, scheduleVersion, staff.role, reason]), [
      ['Processed', 2, 'coordinator', null],
      ['Reopened', 1, 'coordinator', 'A tutorial moved rooms'],
      ['Processed', 1, 'advisor', null],
    ]);
  });

  await t.test('lifecycle actions need the advising period to be open', async () => {
    const student = await makeStudent();
    await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: new Date(Date.now() - 2 * day) } });
    try {
      assert.equal((await call('GET', path(student), advisor)).status, 409);
      assert.equal((await call('PATCH', path(student, 'ready'), advisor)).status, 409);
    } finally {
      await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: new Date(Date.now() + 10 * day) } });
    }
  });

  await t.test('Req 81: a slot-change request that arrives during processing puts the schedule back', async () => {
    const student = await makeStudent({ status: 'Ready for Student Review' });
    await block(SlotChangeRequest, student, { status: 'Pending' });
    // The request arrives just after the blocker check ran: that check still sees none
    const countDocuments = SlotChangeRequest.countDocuments;
    SlotChangeRequest.countDocuments = function once(...args) {
      SlotChangeRequest.countDocuments = countDocuments;
      return countDocuments.apply(this, args).then(() => 0);
    };
    try {
      const result = await call('PATCH', path(student, 'process'), advisor);
      assert.equal(result.status, 409);
      assert.match(result.body.message, /arrived while the schedule was being processed/);
    } finally {
      SlotChangeRequest.countDocuments = countDocuments;
    }
    const schedule = await StudentSchedule.findOne({ studentId: student._id }).lean();
    assert.equal(schedule.status, 'Ready for Student Review');
    assert.equal(await Notification.countDocuments({ userId: student._id, message: /was processed and is now final/ }), 0);
  });
});
