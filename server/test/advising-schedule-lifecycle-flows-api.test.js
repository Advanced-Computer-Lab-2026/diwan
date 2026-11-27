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
import Notification from '../models/notification.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import { getWorkflowContext, getWorkflowStatus } from '../services/student-workflow.js';

// Req 79-82 with the features around them: roles on every action, the student's side, slot-change requests,
// extra-hours payments, mandatory-course editing, workflow status and changes made by someone else
test('advising schedule lifecycle flows', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('advising_schedule_lifecycle_flows_test'));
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
  const normalStudent = await Student.create({
    fullName: 'Normal', email: 'normal@student.guc.edu.eg', passwordHash, studentId: '64-49000', studentType: 'Normal', major: 'CS', currentSemester: 4,
  });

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
  const csen401 = await makeCourse('CSEN 401', { labHours: 2 });
  const math401 = await makeCourse('MATH 401', { tutorialHours: 2 });
  const rpw401 = await makeCourse('RPW 401', {}, { creditHours: 2 });
  const notOffered = await makeCourse('CPS 402', {}, { creditHours: 2 });
  const offer = (course) => CourseOffering.create({
    courseId: course._id, termId: term._id, instructorIds: [instructor._id], eligibleGroups: [{ major: 'CS', semester: 4 }], isPublished: true, createdBy: admin._id,
  });
  const [o401, o402, oRpw] = [await offer(csen401), await offer(math401), await offer(rpw401)];
  const slot = (offering, type, groupNumber, dayName, startTime) => Slot.create({
    offeringId: offering._id, type, groupNumber, lectureGroup: type === 'Lecture' ? null : 1, maxCapacity: 30,
    sessions: [{ day: dayName, startTime, endTime: `${String(Number(startTime.slice(0, 2)) + 1).padStart(2, '0')}:30`, room: 'C7.01' }],
  });
  const lecture401 = await slot(o401, 'Lecture', 1, 'Sunday', '08:15');
  const lab401 = await slot(o401, 'Lab', 1, 'Monday', '10:00');
  const lecture402 = await slot(o402, 'Lecture', 1, 'Saturday', '08:15');
  const tutorial402 = await slot(o402, 'Tutorial', 1, 'Tuesday', '10:00');
  const tutorial402b = await slot(o402, 'Tutorial', 2, 'Wednesday', '10:00');
  const lectureRpw = await slot(oRpw, 'Lecture', 1, 'Thursday', '10:00');
  const completeSlots = [lecture401, lab401, lecture402, tutorial402];

  let n = 0;
  const makeStudent = async ({ courses = [csen401, math401], slots = completeSlots, status = 'Draft', extra = {}, records = [] } = {}) => {
    n += 1;
    const student = await Student.create({
      fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`, passwordHash, studentId: `64-${40000 + n}`,
      studentType: 'Advising', major: 'CS', currentSemester: 4, gpa: 2, advisorId: advisor._id, ...extra,
    });
    for (const [course, result] of records) {
      await AcademicRecord.create({ studentId: student._id, courseId: course._id, academicYear: '2025/2026', season: 'Winter', result, grade: result === 'unattended' ? null : '5.0' });
    }
    await StudentSchedule.create({ studentId: student._id, termId: term._id, courseIds: courses.map((c) => c._id), slotIds: slots.map((s) => s._id), status });
    return student;
  };
  const path = (student, action = 'lifecycle') => `/api/advising-schedules/${student.studentId}/${action}`;
  const statusOf = async (student) => (await StudentSchedule.findOne({ studentId: student._id }).lean()).status;
  const mySchedule = (student) => call('GET', `/api/schedules/me?termId=${term._id}`, student);
  const workflowOf = async (student) => {
    const schedule = await StudentSchedule.findOne({ studentId: student._id }).lean();
    const events = await StudentWorkflowEvent.find({ studentId: student._id }).lean();
    return getWorkflowStatus(student, schedule, getWorkflowContext(events, schedule)).workflowStatus;
  };

  await t.test('every lifecycle action checks the role, the advising membership and the advisor scope', async () => {
    const student = await makeStudent();
    const actions = [['GET', 'lifecycle'], ['PATCH', 'ready'], ['PATCH', 'process'], ['PATCH', 'reopen', { reason: 'A valid reason' }]];
    for (const [method, action, body] of actions) {
      assert.equal((await call(method, path(student, action), null, body)).status, 401, `${action} logged out`);
      for (const actor of [admin, normalStudent, student, removedAdvisor, otherAdvisor]) {
        assert.equal((await call(method, path(student, action), actor, body)).status, 403, `${action} by ${actor.fullName}`);
      }
      assert.equal((await call(method, `/api/advising-schedules/64-99999/${action}`, coordinator, body)).status, 404, `${action} unknown student`);
      assert.equal((await call(method, `/api/advising-schedules/not-an-id/${action}`, coordinator, body)).status, 400, `${action} bad id`);
    }
    // A normal student is not an advising student, so there is no advising schedule to act on
    assert.equal((await call('GET', path(normalStudent), coordinator)).status, 404);
    assert.equal(await statusOf(student), 'Draft');
  });

  await t.test('every action needs a schedule this term', async () => {
    const student = await makeStudent();
    await StudentSchedule.deleteOne({ studentId: student._id });
    for (const [method, action, body] of [['GET', 'lifecycle'], ['PATCH', 'ready'], ['PATCH', 'process'], ['PATCH', 'reopen', { reason: 'A valid reason' }]]) {
      const result = await call(method, path(student, action), advisor, body);
      assert.equal(result.status, 404, action);
      assert.match(result.body.message, /no schedule for this term/);
    }
  });

  await t.test('a Coordinator can run the whole cycle for any advising student', async () => {
    const student = await makeStudent();
    assert.equal((await call('PATCH', path(student, 'ready'), coordinator)).status, 200);
    assert.equal((await call('PATCH', path(student, 'process'), coordinator)).status, 200);
    const reopened = await call('PATCH', path(student, 'reopen'), coordinator, { reason: '  Room changed  ' });
    assert.equal(reopened.status, 200);
    assert.equal(reopened.body.lifecycle.reopenHistory[0].reason, 'Room changed');
    assert.equal(reopened.body.lifecycle.reopenHistory[0].reopenedBy, 'Coordinator Mona');
  });

  await t.test('each action only works from its own step', async () => {
    const ready = await makeStudent({ status: 'Ready for Student Review' });
    assert.match((await call('PATCH', path(ready, 'ready'), advisor)).body.message, /Only a draft can be marked ready/);
    assert.match((await call('PATCH', path(ready, 'reopen'), advisor, { reason: 'Not processed yet' })).body.message, /Only a processed schedule can be reopened/);
    const processed = await makeStudent({ status: 'Processed' });
    const again = await call('PATCH', path(processed, 'process'), advisor);
    assert.equal(again.status, 409);
    assert.match(again.body.message, /already processed/);
    assert.equal((await call('PATCH', path(processed, 'ready'), advisor)).status, 409);
  });

  await t.test('Req 79-80: an empty draft is not complete and cannot be marked ready', async () => {
    const student = await makeStudent({ courses: [], slots: [] });
    const { body } = await call('GET', path(student), advisor);
    assert.deepEqual(body.lifecycle.issues, [{ category: 'Missing slot', message: 'The draft has no courses yet', blocking: true }]);
    const ready = await call('PATCH', path(student, 'ready'), advisor);
    assert.equal(ready.status, 409);
    assert.deepEqual(ready.body.details, [{ path: 'Missing slot', message: 'The draft has no courses yet' }]);
  });

  await t.test('Req 79-80: notes do not block; a mandatory course that is not offered is only a note', async () => {
    const student = await makeStudent({ records: [[notOffered, 'failed']] });
    const { lifecycle } = (await call('GET', path(student), advisor)).body;
    assert.deepEqual(lifecycle.issues.map((issue) => [issue.blocking, issue.message]), [[false, 'CPS 402 is a mandatory course but is not offered this term']]);
    assert.equal(lifecycle.blockingCount, 0);
    assert.equal(lifecycle.canMarkReady, true);
    assert.equal((await call('PATCH', path(student, 'ready'), advisor)).status, 200);
  });

  await t.test('Req 79: a mandatory course that is offered but missing blocks until it is added', async () => {
    const student = await makeStudent({ records: [[rpw401, 'unattended']] });
    let { lifecycle } = (await call('GET', path(student), advisor)).body;
    assert.deepEqual(lifecycle.issues.map((issue) => issue.message), ['RPW 401 is a mandatory course and is offered this term, but it is not in the draft']);
    await StudentSchedule.updateOne({ studentId: student._id }, { $push: { courseIds: rpw401._id, slotIds: lectureRpw._id } });
    ({ lifecycle } = (await call('GET', path(student), advisor)).body);
    assert.deepEqual(lifecycle.issues, []);
  });

  await t.test('Req 79: group mix-ups are listed', async () => {
    const student = await makeStudent({ slots: [lecture401, lab401, lecture402, tutorial402, tutorial402b, lectureRpw] });
    const { lifecycle } = (await call('GET', path(student), advisor)).body;
    assert.deepEqual(lifecycle.issues.map((issue) => issue.message), [
      'MATH 401 has 2 tutorial groups assigned; keep only one',
      'RPW 401 Lecture 1 is assigned but RPW 401 is not in the draft',
    ]);
  });

  await t.test('Req 79: extra hours count only once paid or deferred, never when only approved', async () => {
    // Semester 8, GPA 2: 24 allowed; the draft has 26
    const heavy = await makeCourse('CSEN 499', {}, { creditHours: 18 });
    const heavyOffering = await offer(heavy);
    const heavyLecture = await slot(heavyOffering, 'Lecture', 1, 'Thursday', '13:45');
    const student = await makeStudent({
      courses: [csen401, math401, heavy], slots: [...completeSlots, heavyLecture], extra: { currentSemester: 8, completedHours: 170 },
    });
    const request = await ExtraHoursRequest.create({
      studentId: student._id, termId: term._id, requestedBy: advisor._id, status: 'Approved', settlementStatus: 'Awaiting Payment Choice',
      courses: [{ courseId: rpw401._id, creditHours: 2, isRepeated: false, pricePerHour: 800 }],
    });
    const limitText = async () => (await call('GET', path(student), advisor)).body.lifecycle.issues.map((issue) => issue.message);
    assert.deepEqual(await limitText(), ['The draft has 26 credit hours but the student may take 24']);
    assert.equal((await call('PATCH', path(student, 'ready'), advisor)).status, 409);
    for (const settlementStatus of ['Failed', 'Cancelled', 'Refunded']) {
      await ExtraHoursRequest.updateOne({ _id: request._id }, { $set: { settlementStatus } });
      assert.deepEqual(await limitText(), ['The draft has 26 credit hours but the student may take 24'], settlementStatus);
    }
    for (const settlementStatus of ['Paid', 'Deferred to Next Installment']) {
      await ExtraHoursRequest.updateOne({ _id: request._id }, { $set: { settlementStatus } });
      assert.deepEqual(await limitText(), [], settlementStatus);
    }
    assert.equal((await call('PATCH', path(student, 'ready'), advisor)).status, 200);
  });

  await t.test('Req 80-82: a ready or processed schedule cannot be edited until it is reopened', async () => {
    const student = await makeStudent({ courses: [csen401, math401], records: [[math401, 'failed']] });
    const edit = () => call('PATCH', path(student, 'mandatory-courses'), advisor, { courseIds: [String(math401._id)] });
    assert.equal((await edit()).status, 200);
    await call('PATCH', path(student, 'ready'), advisor);
    assert.equal((await edit()).status, 409);
    await call('PATCH', path(student, 'process'), advisor);
    assert.equal((await edit()).status, 409);
    await call('PATCH', path(student, 'reopen'), advisor, { reason: 'Change the courses' });
    assert.equal((await edit()).status, 200);
  });

  await t.test('Req 80-81: the full flow with a slot-change request from the student', async () => {
    const student = await makeStudent();
    assert.equal((await mySchedule(student)).status, 404);
    assert.equal(await workflowOf(student), 'Draft');

    // Req 80: ready gives read-only access and enables pre-processing slot-change requests
    assert.equal((await call('PATCH', path(student, 'ready'), advisor)).status, 200);
    const visible = await mySchedule(student);
    assert.equal(visible.status, 200);
    assert.equal(visible.body.canDownload, false);
    assert.equal(await workflowOf(student), 'Ready for Student Review');
    const slotChange = await call('POST', '/api/slot-change-requests/me', student, { currentSlotId: String(tutorial402._id), note: 'Another day please' });
    assert.equal(slotChange.status, 201);
    assert.equal(await workflowOf(student), 'Change Request Pending');

    // Req 81: blocked while the request is pending
    const blocked = await call('PATCH', path(student, 'process'), advisor);
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.code, 'PROCESS_BLOCKED');
    assert.match(blocked.body.message, /1 slot-change request still pending/);
    assert.equal((await call('GET', path(student), advisor)).body.lifecycle.canProcess, false);

    // Once the advisor decides, processing is allowed and the student can download
    assert.equal((await call('PATCH', `/api/slot-change-requests/${slotChange.body.request.id}/decision`, advisor, { decision: 'Rejected', responseNote: 'No seats elsewhere' })).status, 200);
    assert.equal((await call('GET', path(student), advisor)).body.lifecycle.canProcess, true);
    assert.equal((await call('PATCH', path(student, 'process'), advisor)).status, 200);
    assert.equal((await mySchedule(student)).body.canDownload, true);
    assert.equal(await workflowOf(student), 'Processed');

    // Req 81: no new pre-processing slot-change request after processing
    const late = await call('POST', '/api/slot-change-requests/me', student, { currentSlotId: String(tutorial402._id) });
    assert.equal(late.status, 409);

    // Req 82: reopening hides it again and the workflow shows Reopened
    assert.equal((await call('PATCH', path(student, 'reopen'), advisor, { reason: 'The lab moved' })).status, 200);
    assert.equal((await mySchedule(student)).status, 404);
    assert.equal(await workflowOf(student), 'Reopened');
    const messages = (await Notification.find({ userId: student._id }).sort({ createdAt: 1 }).lean()).map((note) => note.message);
    assert.equal(messages.filter((message) => /ready for your review|was processed and is now final|reopened for changes/.test(message)).length, 3);
  });

  await t.test('Req 81: several blockers are listed together', async () => {
    const student = await makeStudent({ status: 'Ready for Student Review' });
    await call('POST', '/api/slot-change-requests/me', student, { currentSlotId: String(tutorial402._id) });
    await ExtraHoursRequest.create({
      studentId: student._id, termId: term._id, requestedBy: advisor._id, status: 'Approved', settlementStatus: 'Awaiting Payment Choice',
      courses: [{ courseId: rpw401._id, creditHours: 2, isRepeated: false, pricePerHour: 800 }],
    });
    const { lifecycle } = (await call('GET', path(student), advisor)).body;
    assert.deepEqual(lifecycle.processBlockers, [
      '1 slot-change request still pending',
      "1 approved extra-hours request still waiting for the student's payment choice",
    ]);
    const result = await call('PATCH', path(student, 'process'), advisor);
    assert.equal(result.body.details.length, 2);
  });

  await t.test('Req 81: a ready schedule that became invalid is processed only after it is fixed', async () => {
    const student = await makeStudent({ status: 'Ready for Student Review' });
    await CourseOffering.updateOne({ _id: o401._id }, { $set: { isPublished: false } });
    try {
      const { lifecycle } = (await call('GET', path(student), advisor)).body;
      assert.equal(lifecycle.canProcess, false);
      assert.deepEqual(lifecycle.processBlockers, []);
      assert.deepEqual(lifecycle.issues.map((issue) => issue.message), ['CSEN 401 is not published for this term']);
      assert.equal((await call('PATCH', path(student, 'process'), advisor)).status, 409);
    } finally {
      await CourseOffering.updateOne({ _id: o401._id }, { $set: { isPublished: true } });
    }
    assert.equal((await call('PATCH', path(student, 'process'), advisor)).status, 200);
  });

  await t.test('if the draft changes while it is being marked ready, nothing happens and the user is told to reload', async () => {
    const student = await makeStudent();
    const original = StudentSchedule.findOneAndUpdate;
    StudentSchedule.findOneAndUpdate = function changedMeanwhile() { return original.call(this, { _id: null }); };
    try {
      const result = await call('PATCH', path(student, 'ready'), advisor);
      assert.equal(result.status, 409);
      assert.match(result.body.message, /changed by someone else/);
    } finally {
      StudentSchedule.findOneAndUpdate = original;
    }
    assert.equal(await statusOf(student), 'Draft');
    assert.equal(await StudentWorkflowEvent.countDocuments({ studentId: student._id }), 0);
    assert.equal(await Notification.countDocuments({ userId: student._id }), 0);
  });

  await t.test('the reopen reason accepts 5 to 500 characters', async () => {
    const student = await makeStudent({ status: 'Processed' });
    assert.equal((await call('PATCH', path(student, 'reopen'), advisor, { reason: 'four' })).status, 400);
    assert.equal((await call('PATCH', path(student, 'reopen'), advisor, { reason: 'x'.repeat(500) })).status, 200);
  });

  await t.test('process and reopen also need the advising period to be open', async () => {
    const ready = await makeStudent({ status: 'Ready for Student Review' });
    const processed = await makeStudent({ status: 'Processed' });
    await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: new Date(Date.now() - 2 * day) } });
    try {
      assert.equal((await call('PATCH', path(ready, 'process'), advisor)).status, 409);
      assert.equal((await call('PATCH', path(processed, 'reopen'), advisor, { reason: 'Too late now' })).status, 409);
    } finally {
      await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: new Date(Date.now() + 10 * day) } });
    }
    assert.equal(await statusOf(ready), 'Ready for Student Review');
    assert.equal(await statusOf(processed), 'Processed');
  });
});
