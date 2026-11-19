import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import DeferredCharge from '../models/deferred-charge.js';
import Instructor from '../models/instructor.js';
import { MANDATORY_COURSE_REMOVAL_REASONS } from '../models/mandatory-course-removal.js';
import Slot from '../models/slot.js';
import SlotChangeRequest from '../models/slot-change-request.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import { courses } from '../seed/data/courses.js';
import { lifecycleCases, lifecycleOfferings, passedCourses } from '../seed/data/schedule-lifecycle.js';
import { advisingStudents, advisors, normalStudents } from '../seed/data/users.js';
import { resetScheduleLifecycle, seedScheduleLifecycle } from '../seed/schedule-lifecycle-seed.js';

const READY = 'Ready for Student Review';
const NOTE = (message) => `note: ${message}`;

// What each case must show on "Validation and processing" (Req 79-82). Issues are listed as the API returns them.
const EXPECTED = {
  A: {
    status: 'Draft', canMarkReady: false,
    issues: [
      'CSEN 301 has no tutorial group assigned',
      'MATH 301 has no tutorial group assigned',
      'CSEN 301 needs CSEN 202 passed first',
      'ELCT 301 is not published for this term',
      'CPS 402 has no offering in this term',
      'CSEN 301 Lecture 1 and CSEN 301 Lab 2 both meet on Thursday at 08:15',
    ],
  },
  B: {
    status: 'Draft', canMarkReady: false,
    issues: [NOTE('CPS 402 is a mandatory course but is not offered this term'), 'DE 303 is a mandatory course and is offered this term, but it is not in the draft'],
  },
  C: {
    status: 'Draft', canMarkReady: false,
    issues: [
      'CSEN 301 has 2 tutorial groups assigned; keep only one',
      'MATH 301 Tutorial 2 belongs to Lecture 2, but Lecture 1 is assigned',
      'DE 303 Lecture 1 is assigned but DE 303 is not in the draft',
    ],
  },
  D: { status: 'Draft', canMarkReady: false, issues: ['CSEN 301 Lab 3 has 2 students but only 1 seat'] },
  E: {
    status: 'Draft', canMarkReady: false, issues: ['The draft has 25 credit hours but the student may take 24'],
    blockers: ["1 approved extra-hours request still waiting for the student's payment choice"],
  },
  F: { status: 'Draft', canMarkReady: true, issues: [] },
  G: { status: 'Draft', canMarkReady: false, issues: ['The draft has no courses yet'] },
  H: { status: 'Draft', canMarkReady: true, issues: [NOTE('CPS 402 is a mandatory course but is not offered this term')] },
  I: { status: 'Draft', canMarkReady: true, issues: [] },
  J: { status: READY, canProcess: true, issues: [] },
  K: { status: READY, canProcess: false, issues: [], blockers: ['1 slot-change request still pending'] },
  L: { status: READY, canProcess: false, issues: [], blockers: ["1 approved extra-hours request still waiting for the student's payment choice"] },
  M: {
    status: READY, canProcess: false, issues: [NOTE('CPS 402 is a mandatory course but is not offered this term')],
    blockers: ['1 request still waiting for Coordinator approval'],
  },
  N: { status: READY, canProcess: false, issues: ['ELCT 301 is not published for this term'] },
  O: { status: 'Processed', canReopen: true, issues: [], history: 0 },
  P: { status: 'Draft', canMarkReady: true, issues: [], history: 1 },
  Q: { status: 'Processed', canReopen: true, issues: [], history: 1 },
};

// Req 79-82: the seed data describes a consistent situation before anything is written
test('schedule lifecycle seed data is internally consistent', () => {
  const codes = new Set(courses.map((course) => course.code));
  const labels = new Set(lifecycleOfferings.flatMap(({ code, slots }) => slots.map((slot) => `${code} ${slot.type} ${slot.groupNumber}`)));
  const existing = [...advisingStudents, ...normalStudents];
  assert.deepEqual(lifecycleCases.map((item) => item.case), Object.keys(EXPECTED), 'one case per expectation, in order');
  assert.deepEqual([...new Set(lifecycleCases.map((item) => item.status))].sort(), ['Draft', 'Processed', READY], 'every schedule status is shown');
  assert.equal(new Set(lifecycleCases.map((item) => item.studentId)).size, lifecycleCases.length, 'one student per case');
  assert.equal(new Set(lifecycleCases.map((item) => item.email)).size, lifecycleCases.length, 'one email per case');
  for (const offering of lifecycleOfferings) assert.ok(codes.has(offering.code), `no course ${offering.code}`);

  for (const item of lifecycleCases) {
    const label = `case ${item.case}`;
    assert.ok(!existing.some((student) => student.studentId === item.studentId || student.email === item.email), `${label}: student already in users.js`);
    assert.ok(advisors.some((advisor) => advisor.email === item.advisorEmail && advisor.inAdvisingSystem), `${label}: not an active advisor`);
    for (const code of [...item.courses, ...(item.passed ?? passedCourses), ...(item.failed ?? [])]) assert.ok(codes.has(code), `${label}: no course ${code}`);
    for (const group of item.groups) assert.ok(labels.has(group), `${label}: no group ${group}`);
    for (const group of item.overfilled ?? []) assert.ok(item.groups.includes(group), `${label}: over-filled group not in the schedule`);
    if (item.pendingSlotChange) assert.ok(item.groups.includes(item.pendingSlotChange.group), `${label}: slot change for a group not in the schedule`);
    if (item.extraHours) assert.ok(['Awaiting Payment Choice', 'Deferred to Next Installment'].includes(item.extraHours.settlement), `${label}: settlement`);
    if (item.pendingRemoval) {
      assert.ok(MANDATORY_COURSE_REMOVAL_REASONS.includes(item.pendingRemoval.reason), `${label}: removal reason`);
      assert.ok(item.failed?.includes(item.pendingRemoval.course), `${label}: removal of a course that is not mandatory`);
    }
    for (const { reason } of item.reopened ?? []) assert.ok(reason.length >= 5 && reason.length <= 500, `${label}: reopen reason length`);
    assert.ok(!(item.failed ?? []).some((code) => (item.passed ?? passedCourses).includes(code)), `${label}: a course both passed and failed`);
  }
});

// The seed runs on a fresh database, every case behaves as described, and the reset restores everything
test('schedule lifecycle seed and reset work end to end', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('schedule_lifecycle_seed_test'));
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, actor, body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        Cookie: `token=${jwt.sign({ id: String(actor._id) }, process.env.JWT_SECRET)}`,
        ...(body && { 'Content-Type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  };

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({ ...advisors.find((a) => a.email === 'rania.fouad@guc.edu.eg'), passwordHash });
  await Student.create({ ...normalStudents[0], studentType: 'Normal', passwordHash });
  await Instructor.create({ fullName: 'Dr. Test', email: 'instructor@guc.edu.eg' });
  const day = 86400000;
  const term = await AcademicTerm.create({
    season: 'Winter', academicYear: '2026/2027', termStart: new Date(Date.now() - 10 * day), termEnd: new Date(Date.now() + 90 * day),
    teachingStart: new Date(Date.now() - 10 * day), teachingEnd: new Date(Date.now() + 80 * day),
    advisingDeadline: new Date(Date.now() + 30 * day), swapDeadline: new Date(Date.now() + 5 * day), createdBy: admin._id,
  });
  const idOf = new Map(courses.map((course) => [course.code, new mongoose.Types.ObjectId()]));
  await Course.insertMany(courses.map((course) => ({
    ...course, _id: idOf.get(course.code), prerequisites: course.prerequisites.map((code) => idOf.get(code)), createdBy: admin._id,
  })));

  assert.match(await seedScheduleLifecycle({ adminId: admin._id, coordinatorId: coordinator._id }), /17 lifecycle cases in Winter 2026\/2027/);

  const byCase = new Map(lifecycleCases.map((item) => [item.case, item]));
  const student = (letter) => Student.findOne({ studentId: byCase.get(letter).studentId }).lean();
  const lifecycleOf = async (letter) => (await call('GET', `/api/advising-schedules/${byCase.get(letter).studentId}/lifecycle`, advisor)).body.lifecycle;
  const issueTexts = (lifecycle) => lifecycle.issues.map((issue) => (issue.blocking ? issue.message : NOTE(issue.message)));
  const overfilled = new Set(lifecycleCases.flatMap((item) => item.overfilled ?? []));

  const assertCases = async () => {
    for (const [letter, expected] of Object.entries(EXPECTED)) {
      const lifecycle = await lifecycleOf(letter);
      assert.equal(lifecycle.status, expected.status, `case ${letter} status`);
      assert.deepEqual(issueTexts(lifecycle), expected.issues, `case ${letter} issues`);
      assert.deepEqual(lifecycle.processBlockers, expected.blockers ?? [], `case ${letter} blockers`);
      assert.equal(lifecycle.canMarkReady, expected.canMarkReady ?? false, `case ${letter} can mark ready`);
      assert.equal(lifecycle.canProcess, expected.canProcess ?? false, `case ${letter} can process`);
      assert.equal(lifecycle.canReopen, expected.canReopen ?? false, `case ${letter} can reopen`);
      assert.equal(lifecycle.reopenHistory.length, expected.history ?? 0, `case ${letter} reopen history`);
    }
    // Seats: every group counts its students, except the one over-filled on purpose (case D)
    const offeringCodes = new Map((await CourseOffering.find({ termId: term._id }).populate('courseId', 'code').lean()).map((o) => [String(o._id), o.courseId.code]));
    const schedules = await StudentSchedule.find({}).lean();
    for (const slot of await Slot.find({}).lean()) {
      const label = `${offeringCodes.get(String(slot.offeringId))} ${slot.type} ${slot.groupNumber}`;
      const holders = schedules.filter((schedule) => schedule.slotIds.some((id) => id.equals(slot._id))).length;
      if (overfilled.has(label)) assert.equal(slot.assignedCount, slot.maxCapacity + 1, `${label} is over-filled`);
      else assert.equal(slot.assignedCount, holders, `${label} seats`);
    }
  };

  await t.test('every case shows what the data file promises', assertCases);

  await t.test('the student side follows the status: drafts hidden, ready read-only, processed downloadable', async () => {
    for (const item of lifecycleCases) {
      const mine = await call('GET', `/api/schedules/me?termId=${term._id}`, await student(item.case));
      if (item.status === 'Draft') assert.equal(mine.status, 404, `case ${item.case}`);
      else {
        assert.equal(mine.status, 200, `case ${item.case}`);
        assert.equal(mine.body.canDownload, item.status === 'Processed', `case ${item.case} download`);
      }
    }
  });

  await t.test('the cases behave like the real actions', async () => {
    const act = (letter, action, body) => call('PATCH', `/api/advising-schedules/${byCase.get(letter).studentId}/${action}`, advisor, body);
    for (const letter of ['A', 'B', 'C', 'D', 'E', 'G']) assert.equal((await act(letter, 'ready')).status, 409, `case ${letter} cannot be marked ready`);
    for (const letter of ['F', 'H', 'I', 'P']) assert.equal((await act(letter, 'ready')).status, 200, `case ${letter} can be marked ready`);
    for (const letter of ['K', 'L', 'M', 'N']) assert.equal((await act(letter, 'process')).status, 409, `case ${letter} cannot be processed`);
    assert.equal((await act('J', 'process')).status, 200);
    assert.equal((await act('O', 'reopen', { reason: 'Testing the reopen step' })).status, 200);
    const q = await act('Q', 'reopen', { reason: 'Reopened a second time' });
    assert.equal(q.body.lifecycle.reopenHistory.length, 2, 'case Q keeps its earlier reopening');
    // Case K: deciding the pending request unblocks processing
    const request = await SlotChangeRequest.findOne({ studentId: (await student('K'))._id }).lean();
    assert.equal((await call('PATCH', `/api/slot-change-requests/${request._id}/decision`, advisor, { decision: 'Rejected' })).status, 200);
    assert.equal((await act('K', 'process')).status, 200);
    // Case F: the deferred charge exists, as the payment feature would have written it
    assert.equal(await DeferredCharge.countDocuments({ studentId: (await student('F'))._id }), 1);
  });

  await t.test('npm run seed:lifecycle puts every case back, can run again, and catches up an older seed', async () => {
    // Someone published ELCT 301 and deleted a group while testing
    const elct = await CourseOffering.findOne({ termId: term._id, courseId: idOf.get('ELCT 301') });
    await CourseOffering.updateOne({ _id: elct._id }, { $set: { isPublished: true } });
    const math = await CourseOffering.findOne({ termId: term._id, courseId: idOf.get('MATH 301') });
    await Slot.deleteOne({ offeringId: math._id, type: 'Tutorial', groupNumber: 2 });

    assert.match(await resetScheduleLifecycle(), /Reset schedule lifecycle: 17 lifecycle cases/);
    await assertCases();
    assert.match(await resetScheduleLifecycle(), /17 lifecycle cases/);
    await assertCases();
    assert.equal(await Student.countDocuments({ studentId: { $in: lifecycleCases.map((item) => item.studentId) } }), lifecycleCases.length);
    assert.equal(await DeferredCharge.countDocuments({}), 1);
  });
});
