import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet, MongoMemoryServer } from 'mongodb-memory-server';
import scheduleRoutes from '../routes/schedule-routes.js';
import eligibleCourseRoutes from '../routes/eligible-course-routes.js';
import User from '../models/user.js';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Student from '../models/student.js';
import Course from '../models/course.js';
import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import Slot from '../models/slot.js';
import StudentSchedule from '../models/student-schedule.js';
import ScheduleTemplate from '../models/schedule-template.js';
import WalletTransaction from '../models/wallet-transaction.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';

const expect = (response, status) => {
  assert.equal(response.status, status, JSON.stringify(response.body));
  return response.body;
};
const documents = (snapshot, Model) => snapshot.find(([name]) => name === Model.collection.name)[1];

const fixture = async (t, replicaSet) => {
  const secret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  const mongo = replicaSet
    ? await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } })
    : await MongoMemoryServer.create();
  let server;
  t.after(async () => {
    try {
      if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    } finally {
      try { await mongoose.disconnect(); } finally {
        await mongo.stop();
        if (secret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = secret;
      }
    }
  });
  await mongoose.connect(mongo.getUri(`draft_removal_${replicaSet ? 'replica' : 'standalone'}_test`));
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));
  const app = express();
  app.set('env', 'test');
  app.use(express.json(), cookieParser());
  app.use('/api/schedules', scheduleRoutes);
  app.use('/api/eligible-courses', eligibleCourseRoutes);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const staff = (name, extra = {}) => ({
    fullName: name, email: `removal-${name.toLowerCase().replaceAll(' ', '-')}@guc.edu.eg`,
    passwordHash: 'isolated-test-only', ...extra,
  });
  const admin = await Admin.create(staff('Admin'));
  const advisor = await Advisor.create(staff('Advisor', { inAdvisingSystem: true }));
  const assigned = await Advisor.create(staff('Assigned', { inAdvisingSystem: true }));
  const outside = await Advisor.create(staff('Outside'));
  const inactive = await Advisor.create(staff('Inactive', { inAdvisingSystem: true, isActive: false }));
  const coordinator = await Coordinator.create(staff('Coordinator'));
  const inactiveCoordinator = await Coordinator.create(staff('Inactive Coordinator', { isActive: false }));
  const studentData = (number, extra = {}) => ({
    fullName: `Removal Student ${number}`, email: `removal${number}@student.guc.edu.eg`, passwordHash: 'isolated-test-only',
    studentId: `64-${51000 + number}`, studentType: 'Advising', major: 'CS', currentSemester: 8,
    gpa: 2, advisorId: assigned._id, walletBalance: 500, ...extra,
  });
  const [student, normal, unassigned] = await Student.create([
    studentData(1), studentData(2, { studentType: 'Normal' }), studentData(3, { advisorId: null }),
  ]);
  const instructor = await Instructor.create({ fullName: 'Removal Instructor', email: 'removal-instructor@guc.edu.eg' });
  const f = { admin, advisor, coordinator, outside, inactive, inactiveCoordinator, student, normal, unassigned, server };
  let sequence = 100;
  f.makeCourse = (extra = {}) => Course.create({
    code: `CSEN ${++sequence}`, name: 'Removal test course', creditHours: 3, type: 'core',
    studyPlan: [{ major: 'CS', semester: 3 }], offeringSeasons: ['Winter'], prerequisites: [],
    createdBy: admin._id, ...extra,
  });
  f.offer = (course, extra = {}) => CourseOffering.create({
    courseId: course._id, termId: f.term._id, instructorIds: [instructor._id],
    eligibleGroups: [{ major: 'CS', semester: 8 }], isPublished: true, createdBy: admin._id, ...extra,
  });
  f.makeSlot = (source = f.offering, extra = {}) => Slot.create({
    offeringId: source._id, type: 'Lecture', groupNumber: 1,
    sessions: [{ day: 'Sunday', startTime: '08:00', endTime: '10:00', room: 'Removal B1' }],
    maxCapacity: 30, assignedCount: 30, ...extra,
  });
  f.makeSchedule = (extra = {}) => StudentSchedule.create({
    studentId: student._id, termId: f.term._id, selectedCourseIds: [f.course._id], slotIds: [], status: 'Draft', ...extra,
  });
  f.attempt = (course = f.course, result = 'failed', extra = {}) => AcademicRecord.create({
    studentId: student._id, courseId: course._id, result, academicYear: '2025/2026', season: 'Winter',
    grade: result === 'passed' ? 'B' : result === 'failed' ? 'F' : null, ...extra,
  });
  f.project = () => ({ selectedBy: advisor._id, selectedAt: new Date('2026-01-01T12:00:00Z') });
  f.request = async (method, path, body, actor = advisor, token) => {
    const response = await fetch(`${base}${path}`, {
      method, signal: AbortSignal.timeout(15000),
      headers: {
        ...(actor || token ? { Cookie: `token=${token ?? jwt.sign({ id: String(actor._id), tokenVersion: 0 }, process.env.JWT_SECRET)}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    return { status: response.status, body: response.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : text };
  };
  f.path = (publicId = student.studentId) => `/api/schedules/students/${encodeURIComponent(publicId)}/courses`;
  f.payload = (extra = {}) => ({ termId: String(f.term._id), courseId: String(f.course._id), version: 0, ...extra });
  f.remove = (extra = {}, actor = advisor, target = student) => f.request('DELETE', f.path(target.studentId), f.payload(extra), actor);
  f.add = (extra = {}, actor = advisor) => f.request('POST', f.path(), f.payload(extra), actor);
  f.get = (actor = advisor, target = student) => f.request('GET', `/api/eligible-courses/students/${target.studentId}?termId=${f.term._id}`, undefined, actor);
  f.row = (dto, course = f.course) => dto.selectedCourses.find(({ id }) => id === String(course._id));
  f.stored = () => StudentSchedule.collection.findOne({ _id: f.schedule._id });
  f.snapshot = async () => {
    const collections = await mongoose.connection.db.listCollections().toArray();
    return Promise.all(collections.sort((a, b) => a.name.localeCompare(b.name))
      .map(async ({ name }) => [name, await mongoose.connection.db.collection(name).find().sort({ _id: 1 }).toArray()]));
  };
  // Only these fields may change on a successful removal; compare every document, including timestamps elsewhere.
  f.assertRemoved = async (before, slots = [], targetSchedule = f.schedule, course = f.course) => {
    const after = await f.snapshot();
    const saved = documents(after, StudentSchedule).find(({ _id }) => String(_id) === String(targetSchedule._id));
    const expected = documents(before, StudentSchedule).find(({ _id }) => String(_id) === String(targetSchedule._id));
    if (Array.isArray(expected.selectedCourseIds)) expected.selectedCourseIds = expected.selectedCourseIds.filter((id) => String(id).toLowerCase() !== String(course._id));
    if (Array.isArray(expected.slotIds)) expected.slotIds = expected.slotIds.filter((id) => !slots.some((slot) => String(slot._id) === String(id).toLowerCase()));
    expected.__v++;
    assert.ok(saved.updatedAt >= expected.updatedAt);
    expected.updatedAt = saved.updatedAt;
    for (const slot of slots) {
      const previous = documents(before, Slot).find(({ _id }) => String(_id) === String(slot._id));
      const current = documents(after, Slot).find(({ _id }) => String(_id) === String(slot._id));
      previous.assignedCount--;
      assert.ok(current.updatedAt >= previous.updatedAt);
      previous.updatedAt = current.updatedAt;
    }
    assert.deepEqual(after, before);
  };
  f.queueMutation = (t, send) => {
    const authenticated = Promise.withResolvers();
    const findUser = User.findById;
    const auth = t.mock.method(User, 'findById', function (...args) {
      const query = findUser.apply(this, args);
      const exec = query.exec;
      query.exec = async function (...args) {
        const result = await exec.apply(this, args);
        authenticated.resolve();
        return result;
      };
      return query;
    });
    const load = t.mock.method(Student, 'findOne');
    const pending = send();
    const ready = (async () => {
      try {
        await Promise.race([authenticated.promise, pending.then(() => assert.fail('Queued mutation finished before authentication'))]);
        await new Promise(setImmediate);
        assert.equal(load.mock.callCount(), 0, 'the queued mutation must not read its context while the term is locked');
      } finally {
        load.mock.restore();
        auth.mock.restore();
      }
    })();
    return { pending, ready };
  };
  t.beforeEach(async () => {
    await Promise.all([
      Course, AcademicRecord, AcademicTerm, CourseOffering, Slot, StudentSchedule,
      ScheduleTemplate, WalletTransaction, StudentWorkflowEvent,
    ].map((Model) => Model.deleteMany({})));
    await Student.collection.updateOne({ _id: student._id }, { $set: {
      major: 'CS', currentSemester: 8, gpa: 2, walletBalance: 500, completedHours: 0,
    } });
    const term = (academicYear, start, end) => ({
      season: 'Winter', academicYear, termStart: start, termEnd: end, teachingStart: start, teachingEnd: end,
      advisingDeadline: start, swapDeadline: end, createdBy: admin._id,
    });
    [f.term, f.otherTerm] = await AcademicTerm.create([
      term('2035/2036', '2035-09-01', '2036-01-31'), term('2036/2037', '2036-09-01', '2037-01-31'),
    ]);
    f.course = await f.makeCourse();
    f.offering = await f.offer(f.course);
    f.schedule = await f.makeSchedule();
    await WalletTransaction.create({ studentId: student._id, type: 'debit', amount: 10, reference: 'Existing payment', balanceAfter: 500 });
    await StudentWorkflowEvent.create({ studentId: student._id, termId: f.term._id, scope: 'validation', state: 'Valid' });
  });
  return f;
};

test('draft course removal API on an isolated replica set', { timeout: 120000 }, async (t) => {
  const f = await fixture(t, true);

  await t.test('GET and DELETE return the exact full DTO without changing academic or addition rules', async () => {
    const before = await f.snapshot();
    const original = await f.stored();
    const previous = expect(await f.get(), 200);
    const courseRow = {
      id: String(f.course._id), offeringId: String(f.offering._id), code: f.course.code, name: f.course.name,
      creditHours: 3, type: 'core', plannedSemester: 3, offeringSeasons: ['Winter'],
      selected: true, requiresExtraHours: false, prerequisites: [], canAdd: false,
      blockingReasons: ['The course is already selected.'],
    };
    assert.deepEqual(previous, {
      student: { studentId: f.student.studentId, fullName: f.student.fullName, major: 'CS', currentSemester: 8 },
      term: { id: String(f.term._id), season: 'Winter', academicYear: '2035/2036' },
      bachelorProjectSelected: false, unavailableReasons: [], courses: [courseRow], selectionIssues: [],
      selectedCourses: [{
        id: String(f.course._id), code: f.course.code, name: f.course.name, creditHours: 3,
        explicitlySelected: true, assignedSlotCount: 0, mandatory: false, canRemove: true, blockingReasons: [],
      }],
      draft: {
        id: String(original._id), lastSavedAt: original.updatedAt.toISOString(),
        status: 'Draft', version: 0, canAdd: true, blockingReasons: [], selectedCreditHours: 3,
        allowedCreditHours: 24, remainingCreditHours: 21, canRemove: true, removalBlockingReasons: [],
        extraCreditHoursRequired: 0, activatedExtraCreditHours: null,
        extraHoursUnavailableReason: 'Extra-hours activation is not integrated.',
      },
    });
    assert.deepEqual(await f.snapshot(), before);
    const dto = expect(await f.remove(), 200);
    const saved = await f.stored();
    assert.deepEqual(dto, {
      ...previous, selectedCourses: [],
      courses: [{ ...courseRow, selected: false, canAdd: true, blockingReasons: [] }],
      draft: { ...previous.draft, lastSavedAt: saved.updatedAt.toISOString(), version: 1, selectedCreditHours: 0, remainingCreditHours: 24 },
    });
    assert.deepEqual(expect(await f.get(), 200), dto);
    await f.assertRemoved(before);
  });

  await t.test('requires active advising staff membership and valid isolated JWTs', async () => {
    const before = await f.snapshot();
    for (const [actor, status] of [
      [null, 401], [f.admin, 403], [f.student, 403], [f.normal, 403], [f.outside, 403],
      [f.inactive, 401], [f.inactiveCoordinator, 401],
    ]) expect(await f.remove({}, actor), status);
    for (const token of [
      'not-a-jwt', jwt.sign({ id: String(f.advisor._id), exp: 1 }, process.env.JWT_SECRET),
      jwt.sign({ id: String(f.advisor._id), tokenVersion: 1 }, process.env.JWT_SECRET),
      jwt.sign({ id: String(new mongoose.Types.ObjectId()) }, process.env.JWT_SECRET),
    ]) expect(await f.request('DELETE', f.path(), f.payload(), null, token), 401);
    assert.deepEqual(await f.snapshot(), before);
  });

  await t.test('both roles may remove for nonassigned and unassigned advising students, accepting uppercase IDs', async () => {
    const other = await f.makeSchedule({ studentId: f.unassigned._id });
    assert.notEqual(String(f.student.advisorId), String(f.advisor._id));
    for (const [actor, target, schedule] of [[f.advisor, f.student, f.schedule], [f.coordinator, f.unassigned, other]]) {
      const before = await f.snapshot();
      const dto = expect(await f.remove({
        termId: String(f.term._id).toUpperCase(), courseId: String(f.course._id).toUpperCase(),
      }, actor, target), 200);
      assert.equal(dto.student.studentId, target.studentId);
      assert.equal(dto.draft.version, 1);
      assert.deepEqual(dto.selectedCourses, []);
      assert.deepEqual(expect(await f.get(actor, target), 200), dto);
      await f.assertRemoved(before, [], schedule);
    }
  });

  await t.test('strict mutation body requires exactly two ObjectIds and a nonnull safe integer without coercion', async () => {
    const valid = f.payload();
    const bodies = [undefined, null, [], 'bad', 7, {}];
    for (const field of ['termId', 'courseId', 'version']) {
      const missing = { ...valid };
      delete missing[field];
      bodies.push(missing);
      const invalid = field === 'version'
        ? [null, '0', false, [], {}, -1, 0.5, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1]
        : [null, '', 123, false, [], {}, 'abcdefghijkl', 'g'.repeat(24), { $ne: null }];
      bodies.push(...invalid.map((value) => ({ ...valid, [field]: value })));
    }
    const before = await f.snapshot();
    for (const body of bodies) expect(await f.request('DELETE', f.path(), body), 400);
    assert.deepEqual(await f.snapshot(), before);
  });

  await t.test('rejects unknown, prototype, approval, ownership, financial and workflow spoofing fields', async () => {
    const before = await f.snapshot();
    for (const [key, value] of Object.entries({
      unknown: true, studentId: f.unassigned.studentId, selectedBy: String(f.coordinator._id), status: 'Processed',
      selectedCourseIds: [], slotIds: [], __v: 0, canRemove: true, mandatory: false,
      approvedMandatoryRemovals: [String(f.course._id)], refund: 500, walletBalance: 999,
      extraHoursApproved: true, extraHoursPaid: true, allowedCreditHours: 999, $pull: { selectedCourseIds: String(f.course._id) },
    })) expect(await f.remove({ [key]: value }), 400);
    for (const key of ['constructor', '__proto__']) {
      const body = JSON.parse(`{"termId":"${f.term._id}","courseId":"${f.course._id}","version":0,"${key}":{}}`);
      expect(await f.request('DELETE', f.path(), body), 400);
    }
    assert.deepEqual(await f.snapshot(), before);
  });

  await t.test('validates public IDs, distinguishes missing targets and terms, and conflicts on nonselected IDs', async () => {
    const nonselected = await f.makeCourse();
    const before = await f.snapshot();
    for (const publicId of ['not-an-id', String(f.student._id), '64-51001-extra', '{"$ne":null}']) {
      expect(await f.request('DELETE', f.path(publicId), f.payload()), 400);
    }
    for (const publicId of ['64-99999', f.normal.studentId]) expect(await f.request('DELETE', f.path(publicId), f.payload()), 404);
    expect(await f.remove({ termId: String(new mongoose.Types.ObjectId()) }), 404);
    for (const course of [nonselected, { _id: new mongoose.Types.ObjectId() }]) {
      assert.match(expect(await f.remove({ courseId: String(course._id) }), 409).message, /not selected/i);
    }
    assert.deepEqual(await f.snapshot(), before);
  });

  await t.test('missing Draft returns 409 and reads or removals never create a schedule', async () => {
    await StudentSchedule.deleteMany({});
    const before = await f.snapshot();
    const dto = expect(await f.get(), 200);
    assert.deepEqual(dto.selectedCourses, []);
    assert.deepEqual(dto.selectionIssues, []);
    assert.equal(dto.draft.canRemove, false);
    assert.deepEqual(dto.draft.removalBlockingReasons, ['An existing Draft schedule is required. Create the draft before removing courses.']);
    expect(await f.remove(), 409);
    assert.equal(await StudentSchedule.countDocuments(), 0);
    assert.deepEqual(await f.snapshot(), before);
  });

  await t.test('stored status and versions fail closed, stale requests conflict, and the largest valid version increments once', async () => {
    for (const status of ['Ready for Student Review', 'Processed', 'Pending Approval', null]) {
      await StudentSchedule.collection.updateOne({ _id: f.schedule._id }, { $set: { status } });
      const before = await f.snapshot();
      assert.equal(expect(await f.get(), 200).draft.canRemove, false);
      expect(await f.remove(), 409);
      assert.deepEqual(await f.snapshot(), before);
    }
    await StudentSchedule.collection.updateOne({ _id: f.schedule._id }, { $set: { status: 'Draft' } });
    for (const __v of [undefined, null, '0', -1, 0.5, Number.MAX_SAFE_INTEGER]) {
      await StudentSchedule.collection.updateOne({ _id: f.schedule._id }, __v === undefined ? { $unset: { __v: '' } } : { $set: { __v } });
      const before = await f.snapshot();
      const dto = expect(await f.get(), 200);
      assert.equal(dto.draft.version, null);
      assert.equal(dto.draft.canRemove, false);
      expect(await f.remove(), 409);
      assert.deepEqual(await f.snapshot(), before);
    }
    await StudentSchedule.collection.updateOne({ _id: f.schedule._id }, { $set: { __v: Number.MAX_SAFE_INTEGER - 1 } });
    const before = await f.snapshot();
    expect(await f.remove(), 409);
    assert.deepEqual(await f.snapshot(), before);
    const dto = expect(await f.remove({ version: Number.MAX_SAFE_INTEGER - 1 }), 200);
    assert.equal((await f.stored()).__v, Number.MAX_SAFE_INTEGER);
    assert.equal(dto.draft.version, null);
    assert.equal(dto.draft.canRemove, false);
    await f.assertRemoved(before);
  });

  await t.test('uses the inclusive Cairo deadline day and rejects missing, malformed or closed deadlines', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-08T22:30:00Z') });
    for (const advisingDeadline of [undefined, null, 'invalid', new Date('2026-11-08T21:59:59Z')]) {
      await AcademicTerm.collection.updateOne({ _id: f.term._id }, advisingDeadline === undefined
        ? { $unset: { advisingDeadline: '' } } : { $set: { advisingDeadline } });
      const before = await f.snapshot();
      assert.match(expect(await f.get(), 200).draft.removalBlockingReasons.join(' '), /deadline|closed/i);
      expect(await f.remove(), 409);
      assert.deepEqual(await f.snapshot(), before);
    }
    await AcademicTerm.collection.updateOne({ _id: f.term._id }, { $set: { advisingDeadline: new Date('2026-11-09T00:00:00Z') } });
    t.mock.timers.setTime(Date.parse('2026-11-09T21:59:59Z'));
    assert.equal(f.row(expect(await f.get(), 200)).canRemove, true);
    expect(await f.remove(), 200);
    await StudentSchedule.collection.updateOne({ _id: f.schedule._id }, { $set: { selectedCourseIds: [f.course._id] } });
    t.mock.timers.setTime(Date.parse('2026-11-09T22:00:00Z'));
    const before = await f.snapshot();
    expect(await f.remove({ version: 1 }), 409);
    assert.deepEqual(await f.snapshot(), before);
  });

  await t.test('latest year and Makeup results decide mandatory status, ignoring stored fake approvals', async () => {
    const failed = f.course;
    const unattended = await f.makeCourse();
    const recovered = await f.makeCourse();
    const current = await f.makeCourse();
    await StudentSchedule.collection.updateOne({ _id: f.schedule._id }, { $set: {
      selectedCourseIds: [failed._id, unattended._id, recovered._id, current._id],
      approvedMandatoryRemovals: [failed._id, unattended._id],
    } });
    await f.attempt(failed, 'failed', { season: 'Makeup 2' });
    await f.attempt(failed, 'passed', { season: 'Summer' });
    await f.attempt(unattended, 'unattended', { academicYear: '2026/2027' });
    await f.attempt(unattended, 'passed', { season: 'Makeup 2' });
    await f.attempt(recovered, 'passed', { season: 'Makeup 2' });
    await f.attempt(recovered, 'failed', { season: 'Makeup 1' });
    await f.attempt(current, 'current', { academicYear: '2026/2027' });
    await f.attempt(current, 'failed');
    await f.attempt(recovered, 'failed', { studentId: f.unassigned._id, academicYear: '2027/2028' });
    const dto = expect(await f.get(), 200);
    assert.deepEqual(dto.selectedCourses.map(({ mandatory }) => mandatory), [true, true, false, false]);
    const before = await f.snapshot();
    for (const course of [failed, unattended]) assert.match(expect(await f.remove({ courseId: String(course._id) }), 409).message, /mandatory/i);
    assert.deepEqual(await f.snapshot(), before);
    for (const [version, course] of [recovered, current].entries()) {
      const state = await f.snapshot();
      expect(await f.remove({ courseId: String(course._id), version }), 200);
      await f.assertRemoved(state, [], f.schedule, course);
    }
  });

  await t.test('DELETE revalidates mandatory, unknown latest results and deadlines changed after GET', async () => {
    await f.attempt(f.course, 'passed');
    const record = await f.attempt(f.course, 'current', { season: 'Makeup 2' });
    for (const result of ['failed', 'unattended', 'waived', null]) {
      await AcademicRecord.collection.updateOne({ _id: record._id }, { $set: { result: 'current' } });
      assert.equal(f.row(expect(await f.get(), 200)).canRemove, true);
      await AcademicRecord.collection.updateOne({ _id: record._id }, { $set: { result } });
      const before = await f.snapshot();
      const row = f.row(expect(await f.get(), 200));
      assert.equal(row.mandatory, ['failed', 'unattended'].includes(result) ? true : null);
      assert.equal(row.canRemove, false);
      expect(await f.remove(), 409);
      assert.deepEqual(await f.snapshot(), before);
    }
    await AcademicRecord.collection.updateOne({ _id: record._id }, { $set: { result: 'passed' } });
    assert.equal(f.row(expect(await f.get(), 200)).canRemove, true);
    await AcademicTerm.collection.updateOne({ _id: f.term._id }, { $set: { advisingDeadline: new Date('2020-01-01') } });
    const before = await f.snapshot();
    expect(await f.remove(), 409);
    assert.deepEqual(await f.snapshot(), before);
  });

  await t.test('cleanup is independent of GPA, major, semester, budget, publication, prerequisites and project finance', async () => {
    const mandatoryOther = await f.makeCourse();
    await f.attempt(mandatoryOther, 'failed');
    await Student.collection.updateOne({ _id: f.student._id }, { $set: { major: null, currentSemester: 1, gpa: null, walletBalance: 0 } });
    await Course.collection.updateOne({ _id: f.course._id }, { $set: {
      creditHours: 100, offeringSeasons: ['Spring'], studyPlan: [{ major: 'DMET', semester: 10 }], prerequisites: [new mongoose.Types.ObjectId()],
    } });
    await CourseOffering.updateOne({ _id: f.offering._id }, { $set: { isPublished: false, eligibleGroups: [{ major: 'DMET', semester: 10 }] } });
    await StudentSchedule.updateOne({ _id: f.schedule._id }, { $set: { bachelorProject: f.project() } });
    const previous = expect(await f.get(), 200);
    assert.equal(previous.draft.canAdd, false);
    assert.deepEqual(previous.courses, []);
    assert.equal(f.row(previous).canRemove, true);
    const before = await f.snapshot();
    const dto = expect(await f.remove(), 200);
    assert.equal(dto.bachelorProjectSelected, true);
    assert.deepEqual(dto.selectedCourses, []);
    assert.equal(dto.refund, undefined);
    assert.equal(dto.approvedMandatoryRemovals, undefined);
    await f.assertRemoved(before);
  });

  await t.test('orphan catalogue IDs keep nullable summaries and obey raw mandatory records before assigned cleanup', async () => {
    const slot = await f.makeSlot();
    await StudentSchedule.updateOne({ _id: f.schedule._id }, { $set: { slotIds: [slot._id] } });
    await Course.deleteOne({ _id: f.course._id });
    await Student.collection.updateOne({ _id: f.student._id }, { $set: { gpa: null } });
    let dto = expect(await f.get(), 200);
    assert.deepEqual(f.row(dto), {
      id: String(f.course._id), code: null, name: null, creditHours: null,
      explicitlySelected: true, assignedSlotCount: 1, mandatory: false, canRemove: true, blockingReasons: [],
    });
    assert.ok(dto.selectionIssues.some((reason) => /catalogue/.test(reason)));
    await f.attempt(f.course, 'unattended');
    const blocked = await f.snapshot();
    expect(await f.remove(), 409);
    assert.deepEqual(await f.snapshot(), blocked);
    await f.attempt(f.course, 'passed', { season: 'Makeup 2' });
    const before = await f.snapshot();
    dto = expect(await f.remove(), 200);
    assert.deepEqual(dto.selectedCourses, []);
    assert.deepEqual(dto.selectionIssues, []);
    await f.assertRemoved(before, [slot]);
  });

  await t.test('removes all duplicate target references, releases one per distinct assigned slot and preserves every unrelated document', async (t) => {
    const other = await f.makeCourse({ creditHours: 5 });
    const otherSlot = await f.makeSlot(await f.offer(other));
    const lecture = await f.makeSlot(f.offering, { sessions: [
      { day: 'Sunday', startTime: '08:00', endTime: '10:00', room: 'B1' },
      { day: 'Tuesday', startTime: '08:00', endTime: '10:00', room: 'B1' },
    ] });
    const tutorial = await f.makeSlot(f.offering, { type: 'Tutorial', lectureGroup: 1 });
    const lab = await f.makeSlot(f.offering, { type: 'Lab', lectureGroup: 1, assignedCount: 1 });
    await f.makeSlot(f.offering, { groupNumber: 2 });
    const template = await ScheduleTemplate.create({
      termId: f.term._id, major: 'CS', semester: 8, studyGroup: 1, slotIds: [lecture._id, otherSlot._id], createdBy: f.coordinator._id,
    });
    await StudentSchedule.updateOne({ _id: f.schedule._id }, { $set: {
      selectedCourseIds: [f.course._id, other._id, f.course._id, other._id],
      slotIds: [lecture._id, otherSlot._id, lecture._id, tutorial._id, lab._id, lab._id],
      bachelorProject: f.project(), templateId: template._id,
    } });
    await f.makeSchedule({ studentId: f.unassigned._id, slotIds: [lecture._id] });
    await f.makeSchedule({ termId: f.otherTerm._id, slotIds: [lecture._id] });
    await f.attempt(other, 'current');
    const previous = expect(await f.get(), 200);
    assert.equal(f.row(previous).assignedSlotCount, 3);
    assert.equal(f.row(previous).canRemove, true);
    const before = await f.snapshot();
    const exec = mongoose.Query.prototype.exec;
    const sessions = new Set();
    let active = 0, reads = 0;
    t.mock.method(mongoose.Query.prototype, 'exec', async function (...args) {
      const session = this.getOptions().session;
      if (!session || !['find', 'findOne'].includes(this.op)) return exec.apply(this, args);
      sessions.add(session);
      reads++;
      assert.equal(++active, 1, 'queries sharing the transaction session must not overlap');
      try { return await exec.apply(this, args); } finally { active--; }
    });
    const find = StudentSchedule.collection.findOne;
    let readbacks = 0;
    t.mock.method(StudentSchedule.collection, 'findOne', async function (...args) {
      const session = args[1]?.session;
      if (!session || !args[0]._id) return find.apply(this, args);
      assert.ok(sessions.has(session));
      assert.deepEqual(args[1].projection, { selectedCourseIds: 1, slotIds: 1 });
      readbacks++;
      reads++;
      assert.equal(++active, 1, 'raw readback must not overlap another transaction query');
      try { return await find.apply(this, args); } finally { active--; }
    });
    const update = Slot.collection.updateOne;
    const released = [];
    t.mock.method(Slot.collection, 'updateOne', function (...args) {
      assert.ok(args[2].session);
      assert.ok(sessions.has(args[2].session));
      const source = [lecture, tutorial, lab].find(({ _id }) => String(_id) === String(args[0]._id));
      assert.ok(source);
      assert.deepEqual(args[0], {
        _id: source._id, offeringId: { $eq: source.offeringId },
        assignedCount: source.assignedCount, maxCapacity: source.maxCapacity,
      });
      assert.ok(args[1].$set.updatedAt instanceof Date);
      assert.deepEqual(args[1], { $inc: { assignedCount: -1 }, $set: { updatedAt: args[1].$set.updatedAt } });
      released.push(String(args[0]._id));
      return update.apply(this, args);
    });
    const dto = expect(await f.remove(), 200);
    assert.equal(sessions.size, 1);
    assert.equal(readbacks, 1);
    assert.ok(reads >= 9, 'student, term, courses, records, offerings, schedule, slots, assigned offerings and saved references use the session');
    assert.deepEqual(released.sort(), [lecture, tutorial, lab].map(({ _id }) => String(_id)).sort());
    assert.deepEqual(dto.selectedCourses, [f.row(previous, other)]);
    assert.equal(dto.draft.version, 1);
    assert.equal(dto.draft.selectedCreditHours, 5);
    assert.deepEqual(expect(await f.get(), 200), dto);
    await f.assertRemoved(before, [lecture, tutorial, lab]);
    expect(await f.request('GET', `/api/schedules/me?termId=${f.term._id}`, undefined, f.student), 404);
  });

  await t.test('legacy slot-only selections remove without inventing an explicit array', async () => {
    const slot = await f.makeSlot();
    await StudentSchedule.collection.updateOne({ _id: f.schedule._id }, { $set: { slotIds: [slot._id, slot._id] }, $unset: { selectedCourseIds: '' } });
    const previous = expect(await f.get(), 200);
    assert.equal(f.row(previous).explicitlySelected, false);
    assert.equal(f.row(previous).assignedSlotCount, 1);
    const before = await f.snapshot();
    const dto = expect(await f.remove(), 200);
    assert.deepEqual(dto.selectedCourses, []);
    assert.equal(Object.hasOwn(await f.stored(), 'selectedCourseIds'), false);
    await f.assertRemoved(before, [slot]);
  });

  await t.test('uppercase offering course IDs still remove every assigned slot and release the correct seats', async () => {
    const lecture = await f.makeSlot();
    const tutorial = await f.makeSlot(f.offering, { type: 'Tutorial', lectureGroup: 1, assignedCount: 1 });
    await CourseOffering.collection.updateOne({ _id: f.offering._id }, { $set: { courseId: String(f.course._id).toUpperCase() } });
    await StudentSchedule.collection.updateOne({ _id: f.schedule._id }, { $set: { slotIds: [lecture._id, tutorial._id] } });
    const before = await f.snapshot();
    const previous = expect(await f.get(), 200);
    assert.equal(f.row(previous).assignedSlotCount, 2);
    assert.equal(f.row(previous).canRemove, true);
    assert.deepEqual(previous.selectionIssues, []);
    assert.deepEqual(await f.snapshot(), before);
    const dto = expect(await f.remove(), 200);
    assert.equal(dto.draft.version, 1);
    assert.deepEqual(dto.selectedCourses, []);
    assert.deepEqual(dto.selectionIssues, []);
    assert.deepEqual((await f.stored()).selectedCourseIds, []);
    assert.deepEqual((await f.stored()).slotIds, []);
    assert.equal((await Slot.collection.findOne({ _id: lecture._id })).assignedCount, 29);
    assert.equal((await Slot.collection.findOne({ _id: tutorial._id })).assignedCount, 0);
    assert.deepEqual(expect(await f.get(), 200), dto);
    await f.assertRemoved(before, [lecture, tutorial]);
  });

  await t.test('uppercase slot offering and schedule pointers resolve, deduplicate and preserve other pointer variants exactly', async () => {
    const lecture = await f.makeSlot();
    const tutorial = await f.makeSlot(f.offering, { type: 'Tutorial', lectureGroup: 1 });
    await f.makeSlot(f.offering, { groupNumber: 2 });
    const other = await f.makeCourse();
    const otherSlot = await f.makeSlot(await f.offer(other));
    for (const slot of [lecture, tutorial]) {
      await Slot.collection.updateOne({ _id: slot._id }, { $set: { offeringId: String(f.offering._id).toUpperCase() } });
    }
    await StudentSchedule.collection.updateOne({ _id: f.schedule._id }, { $set: {
      selectedCourseIds: [other._id],
      slotIds: [
        lecture._id, String(lecture._id), String(lecture._id).toUpperCase(),
        String(otherSlot._id).toUpperCase(), String(tutorial._id).toUpperCase(), tutorial._id, String(tutorial._id),
      ],
    } });
    await f.makeSchedule({ studentId: f.unassigned._id, slotIds: [lecture._id] });
    const before = await f.snapshot();
    const previous = expect(await f.get(), 200);
    assert.equal(f.row(previous).explicitlySelected, false);
    assert.equal(f.row(previous).assignedSlotCount, 2);
    assert.equal(f.row(previous).canRemove, true);
    assert.equal(previous.courses.find(({ id }) => id === String(f.course._id)).selected, true);
    assert.equal(previous.draft.selectedCreditHours, 6);
    assert.deepEqual(previous.selectionIssues, []);
    assert.deepEqual(await f.snapshot(), before);
    const dto = expect(await f.remove(), 200);
    assert.equal(dto.draft.version, 1);
    assert.deepEqual(dto.selectedCourses, [f.row(previous, other)]);
    assert.deepEqual((await f.stored()).slotIds, [String(otherSlot._id).toUpperCase()]);
    assert.deepEqual(expect(await f.get(), 200), dto);
    await f.assertRemoved(before, [lecture, tutorial]);
  });

  await t.test('slotless and assigned cleanup remove all target ID variants while preserving malformed and orphan neighbors exactly', async (t) => {
    const slot = await f.makeSlot();
    const original = await f.stored();
    const orphan = new mongoose.Types.ObjectId();
    const id = String(f.course._id);
    const neighbors = ['bad', { broken: true }, null, orphan, { $ne: null }, `prefix${id}`, `${id}suffix`];
    await Student.collection.updateOne({ _id: f.student._id }, { $set: { gpa: null } });
    for (const assigned of [false, true]) {
      const selectedCourseIds = [f.course._id, ...neighbors, id, id.toUpperCase(), f.course._id];
      const slotIds = assigned ? [slot._id] : [];
      await StudentSchedule.collection.replaceOne({ _id: f.schedule._id }, { ...original, selectedCourseIds, slotIds });
      const before = await f.snapshot();
      const previous = expect(await f.get(), 200);
      assert.equal(previous.draft.canAdd, false);
      assert.equal(previous.draft.selectedCreditHours, null);
      assert.equal(previous.draft.allowedCreditHours, null);
      assert.equal(previous.draft.remainingCreditHours, null);
      assert.equal(f.row(previous).mandatory, false);
      assert.equal(f.row(previous).canRemove, true);
      assert.equal(f.row(previous).assignedSlotCount, assigned ? 1 : 0);
      assert.ok(previous.selectionIssues.some((reason) => /explicit course reference/.test(reason)));
      assert.ok(previous.selectionIssues.some((reason) => /catalogue/.test(reason)));
      assert.deepEqual(await f.snapshot(), before);
      const update = StudentSchedule.collection.updateOne;
      let writes = 0;
      const mock = t.mock.method(StudentSchedule.collection, 'updateOne', function (...args) {
        writes++;
        assert.deepEqual(args[0], {
          _id: original._id, status: 'Draft', __v: 0, updatedAt: { $eq: original.updatedAt },
          selectedCourseIds: { $eq: selectedCourseIds }, slotIds: { $eq: slotIds }, bachelorProject: { $eq: null },
        });
        assert.deepEqual(args[1].$pull.selectedCourseIds, { $in: [f.course._id, new RegExp(`^${id}$`, 'i')] });
        assert.ok(args[1].$set.updatedAt instanceof Date);
        assert.equal(Boolean(args[2].session), assigned);
        return update.apply(this, args);
      });
      try {
        const dto = expect(await f.remove({ courseId: id.toUpperCase() }), 200);
        assert.equal(writes, 1);
        assert.equal(dto.draft.version, 1);
        assert.equal(f.row(dto), undefined);
        assert.deepEqual(dto.selectedCourses, [f.row(previous, { _id: orphan })]);
        assert.deepEqual(dto.selectionIssues, previous.selectionIssues);
        assert.deepEqual((await f.stored()).selectedCourseIds, neighbors);
        assert.deepEqual((await f.stored()).slotIds, []);
        assert.deepEqual(expect(await f.get(), 200), dto);
        await f.assertRemoved(before, assigned ? [slot] : []);
      } finally { mock.mock.restore(); }
    }
  });

  await t.test('latest mandatory results with uppercase raw record course IDs remain protected after GET', async () => {
    const slot = await f.makeSlot();
    await StudentSchedule.updateOne({ _id: f.schedule._id }, { $set: { slotIds: [slot._id] } });
    await f.attempt(f.course, 'passed');
    const latest = await f.attempt(f.course, 'current', { season: 'Makeup 2' });
    await AcademicRecord.collection.updateOne({ _id: latest._id }, { $set: { courseId: String(f.course._id).toUpperCase() } });
    for (const result of ['failed', 'unattended']) {
      await AcademicRecord.collection.updateOne({ _id: latest._id }, { $set: { result: 'current' } });
      assert.equal(f.row(expect(await f.get(), 200)).canRemove, true);
      await AcademicRecord.collection.updateOne({ _id: latest._id }, { $set: { result } });
      const before = await f.snapshot();
      const row = f.row(expect(await f.get(), 200));
      assert.equal(row.mandatory, true);
      assert.equal(row.canRemove, false);
      assert.match(expect(await f.remove(), 409).message, /mandatory/i);
      assert.deepEqual(await f.snapshot(), before);
    }
  });

  await t.test('missing slots, offerings, invalid course ownership and wrong-term references fail closed globally', async () => {
    const slot = await f.makeSlot();
    const originalOffering = await CourseOffering.collection.findOne({ _id: f.offering._id });
    for (const kind of ['missing slot', 'missing offering', 'invalid course', 'wrong term', 'invalid slot', 'invalid array']) {
      await CourseOffering.collection.replaceOne({ _id: f.offering._id }, originalOffering, { upsert: true });
      await StudentSchedule.collection.updateOne({ _id: f.schedule._id }, { $set: {
        slotIds: kind === 'missing slot' ? [new mongoose.Types.ObjectId()] : kind === 'invalid slot' ? [null]
          : kind === 'invalid array' ? 'bad' : [slot._id],
      } });
      if (kind === 'missing offering') await CourseOffering.deleteOne({ _id: f.offering._id });
      if (kind === 'invalid course') await CourseOffering.collection.updateOne({ _id: f.offering._id }, { $set: { courseId: null } });
      if (kind === 'wrong term') await CourseOffering.updateOne({ _id: f.offering._id }, { $set: { termId: f.otherTerm._id } });
      const before = await f.snapshot();
      const dto = expect(await f.get(), 200);
      assert.equal(dto.draft.canRemove, false, kind);
      assert.equal(f.row(dto).canRemove, false, kind);
      assert.ok(dto.selectionIssues.length > 0, kind);
      expect(await f.remove(), 409);
      assert.deepEqual(await f.snapshot(), before, kind);
    }
  });

  await t.test('invalid target counters conflict without writes, but unrelated invalid counters do not prevent cleanup', async () => {
    const slot = await f.makeSlot();
    await StudentSchedule.updateOne({ _id: f.schedule._id }, { $set: { slotIds: [slot._id] } });
    for (const values of [
      { assignedCount: 0 }, { assignedCount: -1 }, { assignedCount: 0.5 }, { assignedCount: '1' },
      { assignedCount: 31 }, { assignedCount: null }, { assignedCount: Number.MAX_SAFE_INTEGER + 1 }, { maxCapacity: 0 },
    ]) {
      await Slot.collection.updateOne({ _id: slot._id }, { $set: { assignedCount: 30, maxCapacity: 30, ...values } });
      const before = await f.snapshot();
      assert.match(f.row(expect(await f.get(), 200)).blockingReasons.join(' '), /capacity counters/);
      expect(await f.remove(), 409);
      assert.deepEqual(await f.snapshot(), before);
    }
    await Slot.collection.updateOne({ _id: slot._id }, { $set: { assignedCount: 1, maxCapacity: 1 } });
    const other = await f.makeCourse();
    const bad = await f.makeSlot(await f.offer(other), { assignedCount: 0 });
    await StudentSchedule.updateOne({ _id: f.schedule._id }, { $push: { slotIds: bad._id } });
    const before = await f.snapshot();
    assert.equal(f.row(expect(await f.get(), 200)).canRemove, true);
    expect(await f.remove(), 200);
    await f.assertRemoved(before, [slot]);
  });

  await t.test('a failed second seat release aborts the transaction and leaves every document exactly unchanged', async (t) => {
    const first = await f.makeSlot();
    const second = await f.makeSlot(f.offering, { type: 'Tutorial', lectureGroup: 1 });
    await StudentSchedule.updateOne({ _id: f.schedule._id }, { $set: { slotIds: [first._id, second._id] } });
    const before = await f.snapshot();
    const update = Slot.collection.updateOne;
    let writes = 0;
    t.mock.method(Slot.collection, 'updateOne', async function (...args) {
      assert.ok(args[2].session);
      if (++writes === 2) return { matchedCount: 0, modifiedCount: 0 };
      const result = await update.apply(this, args);
      assert.equal(result.modifiedCount, 1);
      return result;
    });
    assert.match(expect(await f.remove(), 409).message, /assigned slot changed/i);
    assert.equal(writes, 2);
    assert.deepEqual(await f.snapshot(), before);
  });

  await t.test('a real CAS mismatch inside the transaction aborts all writes, including the intervening transactional write', async (t) => {
    const slot = await f.makeSlot();
    await StudentSchedule.updateOne({ _id: f.schedule._id }, { $set: { slotIds: [slot._id] } });
    const before = await f.snapshot();
    const update = StudentSchedule.collection.updateOne;
    let guarded = 0;
    t.mock.method(StudentSchedule.collection, 'updateOne', async function (...args) {
      if (args[1]?.$pull) {
        guarded++;
        assert.ok(args[2].session);
        const intervened = await update.call(this, { _id: f.schedule._id }, { $inc: { __v: 1 } }, { session: args[2].session });
        assert.equal(intervened.modifiedCount, 1);
      }
      return update.apply(this, args);
    });
    const release = t.mock.method(Slot.collection, 'updateOne');
    assert.match(expect(await f.remove(), 409).message, /schedule changed/i);
    assert.equal(guarded, 1);
    assert.equal(release.mock.callCount(), 0);
    assert.deepEqual(await f.snapshot(), before);
  });

  await t.test('concurrent removes have one winner without a two-writer barrier or double decrement', async (t) => {
    const slot = await f.makeSlot();
    await StudentSchedule.updateOne({ _id: f.schedule._id }, { $set: { slotIds: [slot._id] } });
    const before = await f.snapshot();
    const update = StudentSchedule.collection.updateOne;
    const entered = Promise.withResolvers();
    const gate = Promise.withResolvers();
    let writes = 0;
    t.mock.method(StudentSchedule.collection, 'updateOne', async function (...args) {
      if (args[1]?.$pull) {
        writes++;
        entered.resolve();
        await gate.promise;
      }
      return update.apply(this, args);
    });
    const first = f.remove();
    let second;
    try {
      await Promise.race([entered.promise, first.then(() => assert.fail('Removal did not reach its write'))]);
      const queued = f.queueMutation(t, () => f.remove({ termId: String(f.term._id).toUpperCase() }, f.coordinator));
      second = queued.pending;
      await queued.ready;
      assert.equal(writes, 1);
    } finally {
      gate.resolve();
      await Promise.allSettled([first, second]);
    }
    const results = await Promise.all([first, second]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
    assert.equal(writes, 1);
    assert.equal(results.find(({ status }) => status === 200).body.draft.version, 1);
    await f.assertRemoved(before, [slot]);
  });

  await t.test('add and remove share the same per-term mutex in both directions', async (t) => {
    const other = await f.makeCourse();
    await f.offer(other);
    const originalSchedule = await f.stored();
    for (const removeFirst of [true, false]) {
      await StudentSchedule.collection.replaceOne({ _id: f.schedule._id }, originalSchedule);
      const update = StudentSchedule.collection.updateOne;
      const entered = Promise.withResolvers();
      const gate = Promise.withResolvers();
      let writes = 0;
      const blocked = t.mock.method(StudentSchedule.collection, 'updateOne', async function (...args) {
        writes++;
        entered.resolve();
        await gate.promise;
        return update.apply(this, args);
      });
      const add = () => f.add({ courseId: String(other._id), termId: String(f.term._id).toUpperCase() }, f.coordinator);
      const first = removeFirst ? f.remove() : add();
      let second;
      try {
        await Promise.race([entered.promise, first.then(() => assert.fail('First mutation did not reach its write'))]);
        const queued = f.queueMutation(t, removeFirst ? add : () => f.remove());
        second = queued.pending;
        await queued.ready;
        assert.equal(writes, 1);
      } finally {
        gate.resolve();
        await Promise.allSettled([first, second]);
        blocked.mock.restore();
      }
      expect(await first, 200);
      expect(await second, 409);
      assert.equal(writes, 1);
      const saved = await f.stored();
      assert.equal(saved.__v, 1);
      assert.deepEqual(saved.selectedCourseIds.map(String), removeFirst ? [] : [f.course._id, other._id].map(String));
    }
  });

  await t.test('an external last-seat acquisition causes a real transaction retry without lost seats or double decrement', async (t) => {
    const slot = await f.makeSlot(f.offering, { maxCapacity: 2, assignedCount: 1 });
    await StudentSchedule.updateOne({ _id: f.schedule._id }, { $set: { slotIds: [slot._id] } });
    const external = await f.makeSchedule({ studentId: f.unassigned._id, selectedCourseIds: [] });
    const update = Slot.collection.updateOne;
    let releases = 0, afterAcquisition;
    t.mock.method(Slot.collection, 'updateOne', async function (...args) {
      if (args[1]?.$inc?.assignedCount !== -1) return update.apply(this, args);
      assert.ok(args[2].session);
      if (++releases === 1) {
        // A separate session bypasses the process mutex and takes the final seat after the transaction's snapshot.
        const session = mongoose.connection.getClient().startSession();
        try {
          await session.withTransaction(async () => {
            const acquired = await Slot.collection.updateOne({
              _id: slot._id, $expr: { $lt: ['$assignedCount', '$maxCapacity'] },
            }, { $inc: { assignedCount: 1 } }, { session });
            assert.equal(acquired.modifiedCount, 1);
            await StudentSchedule.collection.updateOne({ _id: external._id }, {
              $push: { slotIds: slot._id }, $inc: { __v: 1 },
            }, { session });
          });
        } finally { await session.endSession(); }
        afterAcquisition = await f.snapshot();
      }
      return update.apply(this, args);
    });
    const dto = expect(await f.remove(), 200);
    assert.ok(releases >= 2, 'the driver must retry the callback after the real write conflict');
    assert.equal(dto.draft.version, 1);
    assert.equal((await Slot.collection.findOne({ _id: slot._id })).assignedCount, 1);
    assert.deepEqual((await StudentSchedule.collection.findOne({ _id: external._id })).slotIds, [slot._id]);
    await f.assertRemoved(afterAcquisition, [slot]);
  });

  await t.test('DELETE then POST uses the returned version and re-adds only selection, not seats or refunds', async () => {
    const slot = await f.makeSlot();
    await StudentSchedule.updateOne({ _id: f.schedule._id }, { $set: { slotIds: [slot._id] } });
    const before = await f.snapshot();
    const removed = expect(await f.remove(), 200);
    assert.equal(removed.draft.version, 1);
    assert.equal(removed.courses[0].canAdd, true);
    await f.assertRemoved(before, [slot]);
    const afterRemoval = await f.snapshot();
    expect(await f.add(), 409);
    assert.deepEqual(await f.snapshot(), afterRemoval);
    const added = expect(await f.add({ version: removed.draft.version }), 200);
    const saved = await f.stored();
    assert.deepEqual(added, {
      ...removed,
      draft: { ...removed.draft, lastSavedAt: saved.updatedAt.toISOString(), version: 2, selectedCreditHours: 3, remainingCreditHours: 21 },
      courses: removed.courses.map((row) => ({ ...row, selected: true, canAdd: false, blockingReasons: ['The course is already selected.'] })),
      selectedCourses: [{
        id: String(f.course._id), code: f.course.code, name: f.course.name, creditHours: 3,
        explicitlySelected: true, assignedSlotCount: 0, mandatory: false, canRemove: true, blockingReasons: [],
      }],
    });
    assert.deepEqual(expect(await f.get(), 200), added);
    const after = await f.snapshot();
    const expected = documents(afterRemoval, StudentSchedule).find(({ _id }) => String(_id) === String(f.schedule._id));
    Object.assign(expected, { selectedCourseIds: [f.course._id], __v: 2, updatedAt: saved.updatedAt });
    assert.deepEqual(after, afterRemoval);
    assert.deepEqual(saved.slotIds, []);
    assert.equal((await Slot.collection.findOne({ _id: slot._id })).assignedCount, 29);
  });
});

test('draft course removal API on an actual isolated standalone MongoDB', { timeout: 60000 }, async (t) => {
  const f = await fixture(t, false);

  await t.test('slotless CAS cleanup works for duplicate orphan IDs, missing GPA and invalid explicit references', async () => {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    assert.equal(hello.setName, undefined);
    assert.notEqual(hello.msg, 'isdbgrid');
    const neighbors = ['bad', { broken: true }, null];
    await StudentSchedule.collection.updateOne({ _id: f.schedule._id }, { $set: {
      selectedCourseIds: [f.course._id, ...neighbors, String(f.course._id), String(f.course._id).toUpperCase(), f.course._id],
    } });
    await Course.deleteOne({ _id: f.course._id });
    await Student.collection.updateOne({ _id: f.student._id }, { $set: { gpa: null } });
    const previous = expect(await f.get(), 200);
    assert.equal(previous.draft.canAdd, false);
    assert.equal(f.row(previous).canRemove, true);
    assert.equal(f.row(previous).code, null);
    assert.equal(f.row(previous).name, null);
    assert.equal(f.row(previous).creditHours, null);
    assert.ok(previous.selectionIssues.some((reason) => /explicit course reference/.test(reason)));
    const before = await f.snapshot();
    const dto = expect(await f.remove(), 200);
    assert.equal(dto.draft.version, 1);
    assert.deepEqual(dto.selectedCourses, []);
    assert.deepEqual((await f.stored()).selectedCourseIds, neighbors);
    assert.deepEqual(expect(await f.get(), 200), dto);
    await f.assertRemoved(before);
  });

  await t.test('real topology detection leaves reads unchanged and returns 503 without any assigned-removal write', async (t) => {
    const slot = await f.makeSlot();
    await StudentSchedule.updateOne({ _id: f.schedule._id }, { $set: { slotIds: [slot._id] } });
    const before = await f.snapshot();
    const previous = expect(await f.get(), 200);
    assert.equal(previous.courses[0].selected, true);
    assert.equal(previous.draft.selectedCreditHours, 3);
    assert.equal(previous.draft.canRemove, true);
    assert.equal(f.row(previous).canRemove, false);
    assert.match(f.row(previous).blockingReasons.join(' '), /replica-set MongoDB transaction/);
    const scheduleWrite = t.mock.method(StudentSchedule.collection, 'updateOne');
    const seatWrite = t.mock.method(Slot.collection, 'updateOne');
    const transaction = t.mock.method(StudentSchedule.db, 'transaction');
    assert.match(expect(await f.remove(), 503).message, /replica set|replica-set/i);
    assert.equal(scheduleWrite.mock.callCount(), 0);
    assert.equal(seatWrite.mock.callCount(), 0);
    assert.equal(transaction.mock.callCount(), 0);
    assert.deepEqual(expect(await f.get(), 200), previous);
    assert.deepEqual(await f.snapshot(), before);
  });

  await t.test('post-write mandatory, mixed-case record and deadline changes restore only the owned array, preserving external changes', async (t) => {
    const other = await f.makeCourse();
    const slot = await f.makeSlot(await f.offer(other));
    await StudentSchedule.collection.updateOne({ _id: f.schedule._id }, { $set: {
      selectedCourseIds: [
        f.course._id, 'bad', { broken: true }, null, other._id, new mongoose.Types.ObjectId(),
        String(f.course._id), String(f.course._id).toUpperCase(), f.course._id,
      ],
      slotIds: [slot._id], bachelorProject: f.project(),
    } });
    const original = await f.stored();
    const term = await AcademicTerm.collection.findOne({ _id: f.term._id });
    for (const kind of ['mandatory', 'uppercase mandatory', 'deadline']) {
      await StudentSchedule.collection.replaceOne({ _id: f.schedule._id }, original);
      await AcademicTerm.collection.replaceOne({ _id: f.term._id }, term);
      await AcademicRecord.deleteMany({});
      const mixedCase = kind === 'uppercase mandatory';
      const record = await f.attempt(f.course, mixedCase ? 'passed' : 'current', { season: mixedCase ? 'Winter' : 'Makeup 2' });
      const previous = expect(await f.get(), 200);
      assert.equal(f.row(previous).canRemove, true);
      assert.equal(previous.draft.selectedCreditHours, null);
      const update = StudentSchedule.collection.updateOne;
      let external, removedAt, pulls = 0, restores = 0;
      const mock = t.mock.method(StudentSchedule.collection, 'updateOne', async function (...args) {
        if (args[1]?.$pull) {
          pulls++;
          removedAt = args[1].$set.updatedAt;
          assert.ok(removedAt instanceof Date);
          assert.deepEqual(args[0].selectedCourseIds, { $eq: original.selectedCourseIds });
          const result = await update.apply(this, args);
          assert.equal(result.modifiedCount, 1);
          if (mixedCase) await AcademicRecord.collection.insertOne({
            studentId: f.student._id, courseId: String(f.course._id).toUpperCase(),
            result: 'failed', grade: 'F', academicYear: record.academicYear, season: 'Makeup 2',
          });
          else if (kind === 'mandatory') await AcademicRecord.collection.updateOne({ _id: record._id }, { $set: { result: 'failed', grade: 'F' } });
          else await AcademicTerm.collection.updateOne({ _id: f.term._id }, { $set: { advisingDeadline: new Date('2020-01-01') } });
          await Student.collection.updateOne({ _id: f.student._id }, { $set: { walletBalance: 123 } });
          external = await f.snapshot();
          return result;
        }
        if (args[1]?.$set?.selectedCourseIds) {
          restores++;
          assert.deepEqual(args[0].updatedAt, removedAt);
          assert.deepEqual(args[0].selectedCourseIds, {
            $eq: original.selectedCourseIds.filter((id) => String(id).toLowerCase() !== String(f.course._id)),
          });
          assert.deepEqual(args[0].slotIds, { $eq: original.slotIds });
          assert.deepEqual(args[0].bachelorProject, { $eq: original.bachelorProject });
          assert.ok(args[1].$set.updatedAt instanceof Date);
          assert.deepEqual(args[1], {
            $set: { selectedCourseIds: original.selectedCourseIds, updatedAt: args[1].$set.updatedAt }, $inc: { __v: 1 },
          });
        }
        return update.apply(this, args);
      });
      try {
        assert.match(expect(await f.remove(), 409).message, /selection was restored/i);
        assert.equal(pulls, 1);
        assert.equal(restores, 1);
        const saved = await f.stored();
        assert.deepEqual(saved.selectedCourseIds, original.selectedCourseIds);
        assert.equal(saved.__v, 2);
        assert.ok(saved.updatedAt >= original.updatedAt);
        const expected = documents(external, StudentSchedule).find(({ _id }) => String(_id) === String(f.schedule._id));
        Object.assign(expected, { selectedCourseIds: original.selectedCourseIds, __v: 2, updatedAt: saved.updatedAt });
        if (kind !== 'deadline') {
          const fresh = expect(await f.get(), 200);
          assert.equal(fresh.draft.version, 2);
          assert.equal(f.row(fresh).mandatory, true);
          assert.equal(f.row(fresh).canRemove, false);
          assert.match(f.row(fresh).blockingReasons.join(' '), /mandatory/i);
        }
        assert.deepEqual(await f.snapshot(), external);
      } finally { mock.mock.restore(); }
    }
  });

  await t.test('standalone CAS and compensation refuse to overwrite intervening schedule writes', async (t) => {
    const other = await f.makeCourse();
    const slot = await f.makeSlot(await f.offer(other));
    const original = await f.stored();
    const term = await AcademicTerm.collection.findOne({ _id: f.term._id });
    for (const [timing, change] of [
      ['CAS', { selectedCourseIds: [f.course._id, other._id], __v: 1 }],
      ['compensation', { selectedCourseIds: [other._id] }],
      ['compensation', { slotIds: [slot._id] }],
      ['compensation', { status: 'Ready for Student Review' }],
      ['compensation', { __v: 2, bachelorProject: f.project() }],
      ['compensation', { updatedAt: new Date(original.updatedAt.getTime() + 60000) }],
    ]) {
      await StudentSchedule.collection.replaceOne({ _id: f.schedule._id }, original);
      await AcademicTerm.collection.replaceOne({ _id: f.term._id }, term);
      const update = StudentSchedule.collection.updateOne;
      let external, restores = 0;
      const mock = t.mock.method(StudentSchedule.collection, 'updateOne', async function (...args) {
        if (args[1]?.$pull) {
          if (timing === 'CAS') {
            await update.call(this, { _id: f.schedule._id }, { $set: change });
            external = await f.snapshot();
          } else {
            await AcademicTerm.collection.updateOne({ _id: f.term._id }, { $set: { advisingDeadline: new Date('2020-01-01') } });
          }
        } else if (args[1]?.$set?.selectedCourseIds) {
          restores++;
          await update.call(this, { _id: f.schedule._id }, { $set: change });
          external = await f.snapshot();
        }
        return update.apply(this, args);
      });
      try {
        const message = expect(await f.remove(), 409).message;
        assert.match(message, timing === 'CAS' ? /schedule changed/i : /Concurrent changes prevented rollback.*review the draft/i);
        assert.equal(restores, timing === 'CAS' ? 0 : 1);
        assert.ok(external);
        assert.deepEqual(await f.snapshot(), external);
      } finally { mock.mock.restore(); }
    }
  });
});
