import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import scheduleRoutes from '../routes/schedule-routes.js';
import eligibleCourseRoutes from '../routes/eligible-course-routes.js';
import offeringRoutes from '../routes/course-offering-routes.js';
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

test('draft course API on isolated MongoDB', async (t) => {
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  const mongo = await MongoMemoryServer.create();
  let server;
  t.after(async () => {
    try {
      if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    } finally {
      try { await mongoose.disconnect(); } finally { await mongo.stop(); }
    }
  });
  await mongoose.connect(mongo.getUri('draft_course_api_test'));
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));
  const app = express();
  app.set('env', 'test');
  app.use(express.json(), cookieParser());
  app.use('/api/schedules', scheduleRoutes);
  app.use('/api/eligible-courses', eligibleCourseRoutes);
  app.use('/api/course-offerings', offeringRoutes);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const staff = (name, extra = {}) => ({
    fullName: name, email: `draft-${name.toLowerCase().replaceAll(' ', '-')}@guc.edu.eg`,
    passwordHash: 'isolated-test-only', ...extra,
  });
  const admin = await Admin.create(staff('Admin'));
  const advisor = await Advisor.create(staff('Advisor', { inAdvisingSystem: true }));
  const assigned = await Advisor.create(staff('Assigned', { inAdvisingSystem: true }));
  const outside = await Advisor.create(staff('Outside'));
  const inactiveAdvisor = await Advisor.create(staff('Inactive Advisor', { inAdvisingSystem: true, isActive: false }));
  const coordinator = await Coordinator.create(staff('Coordinator'));
  const inactiveCoordinator = await Coordinator.create(staff('Inactive Coordinator', { isActive: false }));
  const studentData = (number, extra = {}) => ({
    fullName: `Draft Student ${number}`, email: `draft${number}@student.guc.edu.eg`, passwordHash: 'isolated-test-only',
    studentId: `64-${41000 + number}`, studentType: 'Advising', major: 'CS', currentSemester: 8,
    gpa: 2, advisorId: assigned._id, walletBalance: 500, ...extra,
  });
  const [student, normal, unassigned, inactiveStudent] = await Student.create([
    studentData(1), studentData(2, { studentType: 'Normal' }), studentData(3, { advisorId: null }),
    studentData(4, { isActive: false }),
  ]);
  const instructor = await Instructor.create({ fullName: 'Draft Instructor', email: 'draft-instructor@guc.edu.eg' });
  let winter, otherWinter, candidate, offering, schedule;
  let sequence = 300;
  const makeCourse = (extra = {}) => Course.create({
    code: `CSEN ${++sequence}`, name: 'Draft test course', creditHours: 3, type: 'core',
    studyPlan: [{ major: 'CS', semester: 3 }], offeringSeasons: ['Winter'], prerequisites: [],
    createdBy: admin._id, ...extra,
  });
  const offer = (course, extra = {}) => CourseOffering.create({
    courseId: course._id, termId: winter._id, instructorIds: [instructor._id],
    eligibleGroups: [{ major: 'CS', semester: 8 }], isPublished: true, createdBy: admin._id, ...extra,
  });
  const makeSlot = (source, extra = {}) => Slot.create({
    offeringId: source._id, type: 'Lecture', groupNumber: 1,
    sessions: [{ day: 'Sunday', startTime: '08:00', endTime: '10:00', room: 'Draft B1' }],
    maxCapacity: 30, assignedCount: 30, ...extra,
  });
  const makeSchedule = (extra = {}) => StudentSchedule.create({
    studentId: student._id, termId: winter._id, selectedCourseIds: [], slotIds: [], status: 'Draft', ...extra,
  });
  const attempt = (course, result, extra = {}) => AcademicRecord.create({
    studentId: student._id, courseId: course._id, result, academicYear: '2025/2026', season: 'Winter',
    grade: result === 'passed' ? 'B' : result === 'failed' ? 'F' : null, ...extra,
  });
  const project = () => ({ selectedBy: advisor._id, selectedAt: new Date('2026-01-01T12:00:00Z') });
  const request = async (method, path, body, actor = advisor, token) => {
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
  const path = (publicId = student.studentId) => `/api/schedules/students/${encodeURIComponent(publicId)}/courses`;
  const payload = (extra = {}) => ({ termId: String(winter._id), courseId: String(candidate._id), version: 0, ...extra });
  const add = (extra = {}, actor = advisor, target = student) => request('POST', path(target.studentId), payload(extra), actor);
  const get = (actor = advisor, target = student) => request('GET', `/api/eligible-courses/students/${target.studentId}?termId=${winter._id}`, undefined, actor);
  const expect = (result, status) => {
    assert.equal(result.status, status, JSON.stringify(result.body));
    return result.body;
  };
  const row = (dto, course = candidate) => dto.courses.find(({ id }) => id === String(course._id));
  const stored = () => StudentSchedule.collection.findOne({ _id: schedule._id });
  const snapshot = async (mutableScheduleId) => {
    const collections = await mongoose.connection.db.listCollections().toArray();
    return Promise.all(collections.sort((left, right) => left.name.localeCompare(right.name)).map(async ({ name }) => {
      const documents = await mongoose.connection.db.collection(name).find().sort({ _id: 1 }).toArray();
      for (const doc of documents) {
        if (name === StudentSchedule.collection.name && String(doc._id) === String(mutableScheduleId)) {
          delete doc.selectedCourseIds;
          delete doc.__v;
          delete doc.updatedAt;
        }
      }
      return [name, documents];
    }));
  };
  const queueRequest = (t, send, operation = 'add') => {
    const readModel = operation === 'delete' ? CourseOffering : User;
    const guardedModel = operation === 'add' ? Student : CourseOffering;
    const guardedMethod = operation === 'add' ? 'findOne' : operation === 'delete' ? 'findById' : 'find';
    const reached = Promise.withResolvers();
    const original = readModel.findById;
    const read = t.mock.method(readModel, 'findById', function (...args) {
      const query = original.apply(this, args);
      const exec = query.exec;
      query.exec = async function (...args) {
        const result = await exec.apply(this, args);
        reached.resolve();
        return result;
      };
      return query;
    });
    const guarded = operation === 'delete' ? read : t.mock.method(guardedModel, guardedMethod);
    const incoming = once(server, 'request');
    let finished = false;
    const pending = send().finally(() => { finished = true; });
    const ready = (async () => {
      try {
        const [, response] = await incoming;
        await Promise.race([reached.promise, pending.then(() => assert.fail('Request finished before reaching the mutation queue'))]);
        // Drain auth/term-lookup continuations, without waiting for the locked HTTP operation.
        await new Promise(setImmediate);
        assert.equal(finished, false);
        assert.equal(response.writableEnded, false);
        assert.equal(guarded.mock.callCount(), operation === 'delete' ? 1 : 0,
          'queued requests must not load their mutation context before the lock is released');
      } finally {
        if (guarded !== read) guarded.mock.restore();
        read.mock.restore();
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
    [winter, otherWinter] = await AcademicTerm.create([
      term('2035/2036', '2035-09-01', '2036-01-31'), term('2036/2037', '2036-09-01', '2037-01-31'),
    ]);
    candidate = await makeCourse();
    offering = await offer(candidate);
    schedule = await makeSchedule();
  });

  await t.test('requires active advising staff, not admins, students or outside advisors', async () => {
    const before = await snapshot();
    for (const [actor, status] of [
      [null, 401], [admin, 403], [student, 403], [normal, 403], [inactiveStudent, 401],
      [outside, 403], [inactiveAdvisor, 401], [inactiveCoordinator, 401],
    ]) expect(await add({}, actor), status);
    for (const token of [
      'not-a-jwt', jwt.sign({ id: String(advisor._id), exp: 1 }, process.env.JWT_SECRET),
      jwt.sign({ id: String(advisor._id), tokenVersion: 1 }, process.env.JWT_SECRET),
      jwt.sign({ id: String(new mongoose.Types.ObjectId()) }, process.env.JWT_SECRET),
    ]) expect(await request('POST', path(), payload(), null, token), 401);
    assert.deepEqual(await snapshot(), before);
  });

  await t.test('both staff roles may add for nonassigned and unassigned advising students', async () => {
    assert.notEqual(String(student.advisorId), String(advisor._id));
    await makeSchedule({ studentId: unassigned._id });
    for (const [actor, target] of [[advisor, student], [coordinator, unassigned]]) {
      const dto = expect(await add({
        termId: String(winter._id).toUpperCase(), courseId: String(candidate._id).toUpperCase(),
      }, actor, target), 200);
      assert.equal(dto.student.studentId, target.studentId);
      assert.equal(dto.draft.version, 1);
      assert.equal(row(dto).selected, true);
      assert.deepEqual(expect(await get(actor, target), 200), dto);
    }
  });

  await t.test('strict body requires ObjectIds and a nonnull safe integer version without coercion', async () => {
    const valid = payload();
    const bodies = [undefined, null, [], 'bad', 7, {}];
    for (const field of ['termId', 'courseId', 'version']) {
      const missing = { ...valid };
      delete missing[field];
      bodies.push(missing);
      const values = field === 'version'
        ? [null, '0', false, [], {}, -1, 0.5, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1]
        : [null, '', 123, false, [], {}, 'abcdefghijkl', 'g'.repeat(24), { $ne: null }];
      bodies.push(...values.map((value) => ({ ...valid, [field]: value })));
    }
    const before = await snapshot();
    for (const body of bodies) expect(await request('POST', path(), body), 400);
    assert.deepEqual(await snapshot(), before);
  });

  await t.test('rejects unknown, ownership, workflow and approval spoofing fields instead of stripping them', async () => {
    const before = await snapshot();
    for (const [key, value] of Object.entries({
      unknown: true, studentId: unassigned.studentId, selectedBy: String(coordinator._id), status: 'Processed',
      selectedCourseIds: [String(candidate._id)], slotIds: [], __v: 0, canAdd: true,
      approvedMandatoryRemovals: [], extraHoursApproved: true, extraHoursPaid: true,
      allowedCreditHours: 999, walletBalance: 999, $set: { status: 'Draft' },
    })) expect(await add({ [key]: value }), 400);
    for (const key of ['constructor', '__proto__']) {
      const result = await request('POST', path(), JSON.parse(`{"termId":"${winter._id}","courseId":"${candidate._id}","version":0,"${key}":{}}`));
      assert.equal(result.status, 400, `Unknown body field ${key} must be rejected: ${JSON.stringify(result.body)}`);
    }
    assert.deepEqual(await snapshot(), before);
  });

  await t.test('rejects malformed public IDs and returns 404 for missing or normal students, terms and courses', async () => {
    const before = await snapshot();
    for (const publicId of ['not-an-id', String(student._id), '64-41001-extra', '{"$ne":null}']) {
      expect(await request('POST', path(publicId), payload()), 400);
    }
    for (const studentId of ['64-99999', normal.studentId]) {
      expect(await request('POST', path(studentId), payload()), 404);
    }
    for (const field of ['termId', 'courseId']) expect(await add({ [field]: String(new mongoose.Types.ObjectId()) }), 404);
    assert.deepEqual(await snapshot(), before);
  });

  await t.test('missing draft is a 409 and neither GET nor POST auto-creates a schedule', async () => {
    await StudentSchedule.deleteMany({});
    const before = await snapshot();
    const dto = expect(await get(), 200);
    assert.deepEqual(dto.draft, {
      id: null, lastSavedAt: null,
      status: null, version: null, canAdd: false,
      blockingReasons: ['An existing Draft schedule is required. Create the draft before adding courses.'],
      selectedCreditHours: 0, allowedCreditHours: 24, remainingCreditHours: 24,
      extraCreditHoursRequired: 0, activatedExtraCreditHours: null,
      extraHoursUnavailableReason: 'Extra-hours activation is not integrated.',
      canRemove: false,
      removalBlockingReasons: ['An existing Draft schedule is required. Create the draft before removing courses.'],
    });
    assert.equal(row(dto).canAdd, false);
    expect(await add(), 409);
    assert.equal(await StudentSchedule.countDocuments(), 0);
    assert.deepEqual(await snapshot(), before);
  });

  await t.test('stored state and versions fail closed, stale versions conflict, and the maximum input is accepted', async () => {
    for (const status of ['Ready for Student Review', 'Processed', 'Pending Approval', null]) {
      await StudentSchedule.collection.updateOne({ _id: schedule._id }, { $set: { status } });
      const before = await snapshot();
      expect(await add(), 409);
      assert.equal(expect(await get(), 200).draft.canAdd, false);
      assert.deepEqual(await snapshot(), before);
    }
    await StudentSchedule.collection.updateOne({ _id: schedule._id }, { $set: { status: 'Draft' } });
    for (const __v of [undefined, null, '0', -1, 0.5, Number.MAX_SAFE_INTEGER]) {
      await StudentSchedule.collection.updateOne({ _id: schedule._id }, __v === undefined
        ? { $unset: { __v: '' } } : { $set: { __v } });
      const before = await snapshot();
      assert.equal(expect(await get(), 200).draft.version, null);
      expect(await add(), 409);
      assert.deepEqual(await snapshot(), before);
    }
    // Mongoose create resets supplied __v; persisted versions must be set after creation.
    await StudentSchedule.collection.updateOne({ _id: schedule._id }, { $set: { __v: 7 } });
    const before = await snapshot();
    expect(await add({ version: 0 }), 409);
    assert.deepEqual(await snapshot(), before);
    const dto = expect(await add({ version: 7 }), 200);
    assert.equal(dto.draft.version, 8);
    assert.deepEqual(expect(await get(), 200), dto);
    await StudentSchedule.collection.updateOne({ _id: schedule._id }, { $set: {
      selectedCourseIds: [], __v: Number.MAX_SAFE_INTEGER - 1,
    } });
    const maximum = expect(await add({ version: Number.MAX_SAFE_INTEGER - 1 }), 200);
    assert.equal((await stored()).__v, Number.MAX_SAFE_INTEGER);
    assert.equal(maximum.draft.version, null);
    assert.equal(maximum.draft.canAdd, false);
    assert.deepEqual(expect(await get(), 200), maximum);
  });

  await t.test('uses the inclusive Cairo deadline day and blocks closed or missing deadlines', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-08T22:30:00Z') });
    for (const advisingDeadline of [null, undefined, new Date('2026-11-08T21:59:59Z')]) {
      await AcademicTerm.collection.updateOne({ _id: winter._id }, advisingDeadline === undefined
        ? { $unset: { advisingDeadline: '' } } : { $set: { advisingDeadline } });
      const before = await snapshot();
      expect(await add(), 409);
      assert.match(expect(await get(), 200).draft.blockingReasons.join(' '), /deadline|closed/i);
      assert.deepEqual(await snapshot(), before);
    }
    await AcademicTerm.collection.updateOne({ _id: winter._id }, { $set: { advisingDeadline: new Date('2026-11-09T00:00:00Z') } });
    t.mock.timers.setTime(Date.parse('2026-11-09T21:59:59Z'));
    assert.equal(expect(await get(), 200).draft.canAdd, true);
    const dto = expect(await add(), 200);
    assert.deepEqual(expect(await get(), 200), dto);
    const another = await makeCourse();
    await offer(another);
    t.mock.timers.setTime(Date.parse('2026-11-09T22:00:00Z'));
    const before = await snapshot();
    expect(await add({ courseId: String(another._id), version: 1 }), 409);
    assert.deepEqual(await snapshot(), before);
  });

  await t.test('missing GPA and semesters 1-2 retain academic rows but cannot grant an allowance', async () => {
    for (const values of [{ gpa: null, currentSemester: 8 }, { gpa: 2, currentSemester: 1 }, { gpa: 2, currentSemester: 2 }]) {
      await Student.collection.updateOne({ _id: student._id }, { $set: values });
      await Course.updateOne({ _id: candidate._id }, { $set: { studyPlan: [{ major: 'CS', semester: 1 }] } });
      await CourseOffering.updateOne({ _id: offering._id }, { $set: { eligibleGroups: [{ major: 'CS', semester: values.currentSemester }] } });
      const before = await snapshot();
      const dto = expect(await get(), 200);
      assert.equal(row(dto).id, String(candidate._id));
      assert.deepEqual(dto.unavailableReasons, []);
      assert.equal(dto.draft.allowedCreditHours, null);
      assert.equal(dto.draft.remainingCreditHours, null);
      assert.equal(dto.draft.selectedCreditHours, 0);
      assert.match(dto.draft.blockingReasons.join(' '), values.gpa === null ? /GPA/ : /semesters 1-2/);
      assert.equal(row(dto).canAdd, false);
      expect(await add(), 409);
      assert.deepEqual(await snapshot(), before);
    }
  });

  await t.test('all latest failed and unattended courses must be in the explicit and slot selection union', async () => {
    const failed = await makeCourse({ creditHours: 5 });
    const unattended = await makeCourse({ creditHours: 4 });
    const recovered = await makeCourse();
    const current = await makeCourse();
    const slot = await makeSlot(await offer(unattended));
    await attempt(failed, 'failed', { season: 'Makeup 2' });
    await attempt(failed, 'passed', { season: 'Summer' });
    await attempt(unattended, 'unattended', { season: 'Makeup 1' });
    await attempt(unattended, 'passed');
    await attempt(recovered, 'passed', { academicYear: '2026/2027' });
    await attempt(recovered, 'failed');
    await attempt(current, 'current', { academicYear: '2026/2027' });
    await attempt(current, 'failed');
    await attempt(candidate, 'failed', { studentId: unassigned._id });
    for (const selectedCourseIds of [[], [failed._id]]) {
      await StudentSchedule.updateOne({ _id: schedule._id }, { $set: { selectedCourseIds } });
      const before = await snapshot();
      assert.match(expect(await get(), 200).draft.blockingReasons.join(' '), /mandatory.*selected/i);
      expect(await add(), 409);
      assert.deepEqual(await snapshot(), before);
    }
    await StudentSchedule.updateOne({ _id: schedule._id }, { $set: { slotIds: [slot._id] } });
    const dto = expect(await add(), 200);
    assert.equal(dto.draft.selectedCreditHours, 12);
    assert.deepEqual((await stored()).selectedCourseIds.map(String), [failed._id, candidate._id].map(String));
    assert.deepEqual(expect(await get(), 200), dto);
  });

  await t.test('unoffered mandatory courses are not waived and unresolved mandatory references fail closed', async () => {
    const mandatory = await makeCourse({ offeringSeasons: ['Spring'] });
    await attempt(mandatory, 'failed');
    let before = await snapshot();
    expect(await add(), 409);
    assert.match(expect(await get(), 200).draft.blockingReasons.join(' '), /mandatory.*selected/i);
    assert.deepEqual(await snapshot(), before);
    await StudentSchedule.updateOne({ _id: schedule._id }, { $set: { selectedCourseIds: [mandatory._id] } });
    assert.equal(expect(await get(), 200).draft.canAdd, true);
    const unknown = { _id: new mongoose.Types.ObjectId() };
    await attempt(unknown, 'unattended');
    before = await snapshot();
    expect(await add(), 409);
    assert.match(expect(await get(), 200).draft.blockingReasons.join(' '), /Mandatory courses.*unknown or unresolved/);
    assert.deepEqual(await snapshot(), before);
  });

  await t.test('POST revalidates exact cohort, publication, term, season and study plan after GET', async () => {
    const mutations = [
      () => CourseOffering.updateOne({ _id: offering._id }, { $set: { eligibleGroups: [{ major: 'CS', semester: 7 }, { major: 'DMET', semester: 8 }] } }),
      () => CourseOffering.updateOne({ _id: offering._id }, { $set: { isPublished: false } }),
      () => CourseOffering.updateOne({ _id: offering._id }, { $set: { termId: otherWinter._id } }),
      () => Course.updateOne({ _id: candidate._id }, { $set: { offeringSeasons: ['Spring'] } }),
      () => Course.updateOne({ _id: candidate._id }, { $set: { studyPlan: [{ major: 'CS', semester: 9 }] } }),
      () => Student.updateOne({ _id: student._id }, { $set: { major: 'DMET' } }),
      () => Student.updateOne({ _id: student._id }, { $set: { currentSemester: 7 } }),
    ];
    for (const mutate of mutations) {
      await CourseOffering.updateOne({ _id: offering._id }, { $set: { termId: winter._id, isPublished: true, eligibleGroups: [{ major: 'CS', semester: 8 }] } });
      await Course.updateOne({ _id: candidate._id }, { $set: { offeringSeasons: ['Winter'], studyPlan: [{ major: 'CS', semester: 3 }] } });
      await Student.updateOne({ _id: student._id }, { $set: { major: 'CS', currentSemester: 8 } });
      assert.equal(row(expect(await get(), 200)).canAdd, true);
      await mutate();
      const before = await snapshot();
      expect(await add(), 409);
      assert.equal(row(expect(await get(), 200)), undefined);
      assert.deepEqual(await snapshot(), before);
    }
  });

  await t.test('POST revalidates latest prerequisites, completed courses and mandatory targets after GET', async () => {
    const prerequisite = await makeCourse();
    await Course.updateOne({ _id: candidate._id }, { $set: { prerequisites: [prerequisite._id] } });
    const newlyMandatory = await makeCourse();
    for (const [course, result] of [[prerequisite, 'failed'], [candidate, 'passed'], [candidate, 'failed'], [candidate, 'unattended'], [newlyMandatory, 'unattended']]) {
      await AcademicRecord.deleteMany({});
      await attempt(prerequisite, 'passed');
      assert.equal(row(expect(await get(), 200)).canAdd, true);
      await attempt(course, result, { season: 'Makeup 2' });
      const before = await snapshot();
      expect(await add(), 409);
      assert.deepEqual(await snapshot(), before);
    }
  });

  await t.test('adds only optional selection, returns the full fresh DTO and preserves seats, finances and workflow', async () => {
    const selected = await makeCourse({ creditHours: 5 });
    const selectedSlot = await makeSlot(await offer(selected));
    await makeSlot(offering);
    await Course.updateOne({ _id: candidate._id }, { $set: { type: 'elective' } });
    await attempt(candidate, 'current');
    const template = await ScheduleTemplate.create({
      termId: winter._id, major: 'CS', semester: 8, studyGroup: 1, slotIds: [selectedSlot._id], createdBy: coordinator._id,
    });
    await StudentSchedule.updateOne({ _id: schedule._id }, { $set: {
      templateId: template._id, slotIds: [selectedSlot._id], selectedCourseIds: [selected._id],
    } });
    await makeSchedule({ termId: otherWinter._id, selectedCourseIds: [candidate._id] });
    await makeSchedule({ studentId: unassigned._id });
    await WalletTransaction.create({ studentId: student._id, type: 'debit', amount: 10, reference: 'Existing payment', balanceAfter: 500 });
    await StudentWorkflowEvent.create({ studentId: student._id, termId: winter._id, scope: 'validation', state: 'Valid' });
    const previous = expect(await get(), 200);
    const before = await snapshot(schedule._id);
    const original = await stored();
    const dto = expect(await add(), 200);
    const saved = await stored();
    assert.deepEqual(dto, {
      ...previous,
      draft: {
        id: String(original._id), lastSavedAt: saved.updatedAt.toISOString(),
        status: 'Draft', version: 1, canAdd: true, blockingReasons: [], selectedCreditHours: 8,
        allowedCreditHours: 24, remainingCreditHours: 16, canRemove: true, removalBlockingReasons: [],
        extraCreditHoursRequired: 0, activatedExtraCreditHours: null,
        extraHoursUnavailableReason: 'Extra-hours activation is not integrated.',
      },
      selectedCourses: [{
        id: String(candidate._id), code: candidate.code, name: candidate.name, creditHours: candidate.creditHours,
        explicitlySelected: true, assignedSlotCount: 0, mandatory: false, canRemove: true, blockingReasons: [],
      }, ...previous.selectedCourses],
      courses: previous.courses.map((course) => ({ ...course, selected: true, canAdd: false, blockingReasons: ['The course is already selected.'] })),
    });
    assert.deepEqual(expect(await get(), 200), dto);
    assert.deepEqual(saved.selectedCourseIds.map(String), [selected._id, candidate._id].map(String));
    assert.equal(saved.__v, original.__v + 1);
    assert.ok(saved.updatedAt >= original.updatedAt);
    assert.deepEqual(await snapshot(schedule._id), before);
    const hidden = expect(await request('GET', `/api/schedules/me?termId=${winter._id}`, undefined, student), 404);
    assert.match(hidden.message, /not ready/i);
    assert.equal(hidden.courses, undefined);
    expect(await get(student), 403);
  });

  await t.test('explicit and legacy slot-only duplicates are 409s without a version or seat change', async () => {
    const slot = await makeSlot(offering);
    for (const legacy of [false, true]) {
      await StudentSchedule.collection.updateOne({ _id: schedule._id }, legacy
        ? { $set: { slotIds: [slot._id] }, $unset: { selectedCourseIds: '' } }
        : { $set: { selectedCourseIds: [candidate._id], slotIds: [] } });
      const before = await snapshot();
      const dto = expect(await get(), 200);
      assert.equal(row(dto).selected, true);
      assert.equal(row(dto).canAdd, false);
      assert.match(expect(await add(), 409).message, /already selected/i);
      assert.deepEqual(await snapshot(), before);
    }
  });

  await t.test('enforces candidate budgets, full selected budgets and a rounded probation exact fit', async () => {
    const selected = await makeCourse({ creditHours: 22 });
    await StudentSchedule.updateOne({ _id: schedule._id }, { $set: { selectedCourseIds: [selected._id] } });
    let before = await snapshot();
    assert.match(row(expect(await get(), 200)).blockingReasons.join(' '), /exceed.*credit hours/);
    expect(await add(), 409);
    assert.deepEqual(await snapshot(), before);
    await Course.updateOne({ _id: selected._id }, { $set: { creditHours: 25 } });
    await Course.updateOne({ _id: candidate._id }, { $set: { creditHours: 0 } });
    before = await snapshot();
    const over = expect(await get(), 200);
    assert.equal(over.draft.selectedCreditHours, 25);
    assert.equal(over.draft.remainingCreditHours, 0);
    expect(await add(), 409);
    assert.deepEqual(await snapshot(), before);
    await Student.updateOne({ _id: student._id }, { $set: { currentSemester: 5, gpa: 3.7 } });
    await CourseOffering.updateOne({ _id: offering._id }, { $set: { eligibleGroups: [{ major: 'CS', semester: 5 }] } });
    await Course.updateOne({ _id: selected._id }, { $set: { creditHours: 20 } });
    await Course.updateOne({ _id: candidate._id }, { $set: { creditHours: 3 } });
    const exact = expect(await add(), 200);
    assert.equal(exact.draft.allowedCreditHours, 23);
    assert.equal(exact.draft.selectedCreditHours, 23);
    assert.equal(exact.draft.remainingCreditHours, 0);
    assert.deepEqual(expect(await get(), 200), exact);
  });

  await t.test('deduplicates repeated explicit IDs and lecture/tutorial slots by course for the budget', async () => {
    const selected = await makeCourse({ creditHours: 10 });
    const other = await makeCourse({ creditHours: 8 });
    const source = await offer(selected);
    const lecture = await makeSlot(source);
    const tutorial = await makeSlot(source, { type: 'Tutorial', lectureGroup: 1 });
    const otherSlot = await makeSlot(await offer(other));
    await Course.updateOne({ _id: candidate._id }, { $set: { creditHours: 6 } });
    await StudentSchedule.updateOne({ _id: schedule._id }, { $set: {
      selectedCourseIds: [selected._id, selected._id], slotIds: [lecture._id, tutorial._id, otherSlot._id],
    } });
    assert.equal(expect(await get(), 200).draft.selectedCreditHours, 18);
    const before = await snapshot(schedule._id);
    const dto = expect(await add(), 200);
    assert.equal(dto.draft.selectedCreditHours, 24);
    assert.equal(dto.draft.remainingCreditHours, 0);
    assert.deepEqual((await stored()).selectedCourseIds.map(String), [selected._id, selected._id, candidate._id].map(String));
    assert.deepEqual(expect(await get(), 200), dto);
    assert.deepEqual(await snapshot(schedule._id), before);
  });

  await t.test('unknown courses, orphan slots or offerings, wrong-term slots and invalid hours block additions', async () => {
    const selected = await makeCourse();
    const source = await offer(selected);
    const slot = await makeSlot(source);
    const foreignSlot = await makeSlot(await offer(selected, { termId: otherWinter._id }));
    for (const kind of ['unknown course', 'missing slot', 'missing offering', 'missing offering course', 'wrong term', 'invalid hours']) {
      await Course.collection.replaceOne({ _id: selected._id }, selected.toObject(), { upsert: true });
      await CourseOffering.collection.replaceOne({ _id: source._id }, source.toObject(), { upsert: true });
      await StudentSchedule.updateOne({ _id: schedule._id }, { $set: {
        selectedCourseIds: kind === 'unknown course' ? [new mongoose.Types.ObjectId()] : [],
        slotIds: kind === 'unknown course' ? [] : [kind === 'missing slot' ? new mongoose.Types.ObjectId() : kind === 'wrong term' ? foreignSlot._id : slot._id],
      } });
      if (kind === 'missing offering') await CourseOffering.deleteOne({ _id: source._id });
      if (kind === 'missing offering course') await Course.deleteOne({ _id: selected._id });
      if (kind === 'invalid hours') await Course.collection.updateOne({ _id: selected._id }, { $set: { creditHours: -1 } });
      const before = await snapshot();
      const dto = expect(await get(), 200);
      assert.equal(dto.draft.selectedCreditHours, null, kind);
      assert.equal(dto.draft.remainingCreditHours, null, kind);
      assert.equal(row(dto).canAdd, false, kind);
      assert.match(dto.draft.blockingReasons.join(' '), kind === 'invalid hours' ? /invalid credit hours/ : /unknown or unresolved/, kind);
      expect(await add(), 409);
      assert.deepEqual(await snapshot(), before);
    }
  });

  await t.test('bachelor companions always require unavailable financial activation, even below the allowance', async () => {
    const humanities = await makeCourse({ code: 'DE 101', type: 'huma', creditHours: 2 });
    const large = await makeCourse({ creditHours: 40 });
    await offer(humanities);
    await offer(large);
    await StudentSchedule.updateOne({ _id: schedule._id }, { $set: { bachelorProject: project() } });
    await Student.updateOne({ _id: student._id }, { $set: { walletBalance: 100000 } });
    const before = await snapshot();
    const dto = expect(await get(), 200);
    assert.equal(dto.bachelorProjectSelected, true);
    assert.equal(dto.draft.remainingCreditHours, 24);
    assert.equal(dto.courses.length, 3);
    for (const course of [candidate, humanities, large]) {
      assert.equal(row(dto, course).requiresExtraHours, true);
      assert.equal(row(dto, course).canAdd, false);
      assert.match(row(dto, course).blockingReasons.join(' '), /extra hours.*financial settlement.*activation is unavailable/i);
      const body = expect(await add({ courseId: String(course._id) }), 409);
      assert.match(body.message, /financial settlement/i);
    }
    assert.deepEqual(await snapshot(), before);
  });

  for (const sameCourse of [false, true]) {
    await t.test(sameCourse ? 'concurrent same-course adds have one winner and no duplicate' : 'concurrent different-course adds cannot exceed the budget, including fresh-version retries', async (t) => {
      const selected = await makeCourse({ creditHours: 20 });
      const second = sameCourse ? candidate : await makeCourse();
      if (!sameCourse) await offer(second);
      await StudentSchedule.updateOne({ _id: schedule._id }, { $set: { selectedCourseIds: [selected._id] } });
      const before = await snapshot(schedule._id);
      const original = StudentSchedule.updateOne;
      let arrivals = 0;
      const entered = Promise.withResolvers();
      const gate = Promise.withResolvers();
      const mock = t.mock.method(StudentSchedule, 'updateOne', async function (...args) {
        if (args[1]?.$addToSet?.selectedCourseIds) {
          arrivals++;
          entered.resolve();
          await gate.promise;
        }
        return original.apply(this, args);
      });
      const first = add();
      let queued;
      try {
        await Promise.race([entered.promise, first.then(() => assert.fail('First add did not reach its write'))]);
        queued = queueRequest(t, () => add({ courseId: String(second._id) }, coordinator));
        await queued.ready;
      } finally {
        gate.resolve();
        await Promise.allSettled([first, queued?.pending]);
        mock.mock.restore();
      }
      const results = await Promise.all([first, queued.pending]);
      assert.equal(arrivals, 1, 'the queued stale-version add must not attempt a database write');
      assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
      const dto = results.find(({ status }) => status === 200).body;
      assert.equal(dto.draft.version, 1);
      assert.equal(dto.draft.selectedCreditHours, 23);
      assert.equal(dto.draft.remainingCreditHours, 1);
      const saved = await stored();
      assert.equal(saved.__v, 1);
      assert.equal(saved.selectedCourseIds.length, 2);
      assert.equal(new Set(saved.selectedCourseIds.map(String)).size, 2);
      assert.deepEqual(expect(await get(), 200), dto);
      assert.deepEqual(await snapshot(schedule._id), before);
      const loser = sameCourse ? candidate : [candidate, second].find((course) => !saved.selectedCourseIds.some((id) => String(id) === String(course._id)));
      const retryBefore = await snapshot();
      expect(await add({ courseId: String(loser._id), version: 0 }), 409);
      const fresh = expect(await add({ courseId: String(loser._id), version: 1 }), 409);
      assert.match(fresh.message, sameCourse ? /already selected/ : /exceed.*credit hours/);
      assert.deepEqual(await snapshot(), retryBefore);
    });
  }

  await t.test('CAS rejects intervening bachelor, status, selection, slot and timestamp mutations without overwriting them', async (t) => {
    const selected = await makeCourse();
    const slot = await makeSlot(await offer(selected));
    const originalDoc = await stored();
    for (const change of [
      { bachelorProject: project() }, { status: 'Ready for Student Review' },
      { selectedCourseIds: [selected._id] }, { slotIds: [slot._id] },
      { updatedAt: new Date(originalDoc.updatedAt.getTime() + 1000) }, { __v: 1 },
    ]) {
      await StudentSchedule.collection.replaceOne({ _id: schedule._id }, originalDoc);
      const original = StudentSchedule.updateOne;
      let afterIntervention;
      const mock = t.mock.method(StudentSchedule, 'updateOne', async function (...args) {
        if (args[1]?.$addToSet?.selectedCourseIds) {
          // Change the actual document without relying on Mongoose's timestamp/version side effects.
          await StudentSchedule.collection.updateOne({ _id: schedule._id }, { $set: change });
          afterIntervention = await snapshot();
        }
        return original.apply(this, args);
      });
      try {
        assert.match(expect(await add(), 409).message, /schedule changed/i);
        assert.ok(afterIntervention);
        assert.deepEqual(await snapshot(), afterIntervention);
      } finally {
        mock.mock.restore();
      }
    }
  });

  await t.test('admin cannot delete a slotless offering selected by the draft-add API', async () => {
    expect(await add(), 200);
    assert.equal(await Slot.countDocuments({ offeringId: offering._id }), 0);
    const before = await snapshot();
    const body = expect(await request('DELETE', `/api/course-offerings/${offering._id}`, undefined, admin), 409);
    assert.match(body.errors.join(' '), /schedule.*select this course/i);
    assert.deepEqual(await snapshot(), before);
  });

  await t.test('admin cannot unpublish a slotless selected offering through targeted or term-wide APIs', async () => {
    expect(await add(), 200);
    const before = await snapshot();
    for (const targets of [{ offeringIds: [String(offering._id)] }, {}]) {
      const body = expect(await request('PATCH', '/api/course-offerings/publish', {
        termId: String(winter._id), publish: false, ...targets,
      }, admin), 409);
      assert.match(body.errors.join(' '), /schedule.*select this course/i);
    }
    assert.deepEqual(await snapshot(), before);
  });

  await t.test('a selection in another term does not block unpublishing or deleting an unrelated offering', async () => {
    expect(await add(), 200);
    const unrelated = await offer(candidate, { termId: otherWinter._id });
    const selectedSchedule = await stored();
    const publication = expect(await request('PATCH', '/api/course-offerings/publish', {
      termId: String(otherWinter._id), publish: false, offeringIds: [String(unrelated._id)],
    }, admin), 200);
    assert.equal(publication.changed, 1);
    assert.equal((await CourseOffering.findById(unrelated._id).lean()).isPublished, false);
    expect(await request('DELETE', `/api/course-offerings/${unrelated._id}`, undefined, admin), 200);
    assert.equal(await CourseOffering.countDocuments({ _id: unrelated._id }), 0);
    assert.equal((await CourseOffering.findById(offering._id).lean()).isPublished, true);
    assert.deepEqual(await stored(), selectedSchedule);
  });

  for (const operation of ['unpublish', 'delete']) {
    for (const addFirst of [true, false]) {
      await t.test(`${addFirst ? 'add' : operation} holds the term lock while ${addFirst ? operation : 'add'} queues`, async (t) => {
        const originalSchedule = await stored();
        const before = await snapshot(schedule._id);
        const entered = Promise.withResolvers();
        const gate = Promise.withResolvers();
        const Model = addFirst ? StudentSchedule : CourseOffering;
        const method = addFirst ? 'updateOne' : operation === 'delete' ? 'deleteOne' : 'findOneAndUpdate';
        const original = Model[method];
        const mock = t.mock.method(Model, method, async function (...args) {
          entered.resolve();
          await gate.promise;
          return original.apply(this, args);
        });
        const adminMutation = () => operation === 'delete'
          ? request('DELETE', `/api/course-offerings/${offering._id}`, undefined, admin)
          : request('PATCH', '/api/course-offerings/publish', {
            termId: String(winter._id), publish: false, offeringIds: [String(offering._id)],
          }, admin);
        const first = addFirst ? add() : adminMutation();
        let queued;
        try {
          await Promise.race([entered.promise, first.then(() => assert.fail('First mutation did not reach its write'))]);
          queued = queueRequest(t, addFirst ? adminMutation : () => add(), addFirst ? operation : 'add');
          await queued.ready;
        } finally {
          gate.resolve();
          await Promise.allSettled([first, queued?.pending]);
          mock.mock.restore();
        }
        const firstResult = await first;
        const secondResult = await queued.pending;
        const addResult = addFirst ? firstResult : secondResult;
        const adminResult = addFirst ? secondResult : firstResult;
        const savedOffering = await CourseOffering.collection.findOne({ _id: offering._id });
        const savedSchedule = await stored();
        if (addFirst) {
          const dto = expect(addResult, 200);
          expect(adminResult, 409);
          assert.equal(row(dto).selected, true);
          assert.equal(savedOffering.isPublished, true);
          assert.deepEqual(savedSchedule.selectedCourseIds.map(String), [String(candidate._id)]);
          assert.equal(savedSchedule.__v, 1);
          assert.deepEqual(expect(await get(), 200), dto);
        } else {
          expect(adminResult, 200);
          assert.match(expect(addResult, 409).message, /no longer eligible/i);
          assert.deepEqual(savedSchedule, originalSchedule);
          assert.equal(row(expect(await get(), 200)), undefined);
          const documents = before.find(([name]) => name === CourseOffering.collection.name)[1];
          const index = documents.findIndex(({ _id }) => String(_id) === String(offering._id));
          if (operation === 'delete') {
            assert.equal(savedOffering, null);
            documents.splice(index, 1);
          } else {
            assert.equal(savedOffering.isPublished, false);
            Object.assign(documents[index], { isPublished: false, __v: 1, updatedAt: savedOffering.updatedAt });
          }
        }
        assert.deepEqual(await snapshot(schedule._id), before);
      });
    }
  }

  await t.test('post-write revalidation rolls back only the owned selection after raw offering, deadline or budget changes', async (t) => {
    const selected = await makeCourse({ creditHours: 20 });
    const selectedSlot = await makeSlot(await offer(selected));
    await StudentSchedule.updateOne({ _id: schedule._id }, { $set: {
      selectedCourseIds: [selected._id], slotIds: [selectedSlot._id],
    } });
    await WalletTransaction.create({ studentId: student._id, type: 'debit', amount: 10, reference: 'Before rollback', balanceAfter: 500 });
    await StudentWorkflowEvent.create({ studentId: student._id, termId: winter._id, scope: 'validation', state: 'Valid' });
    const originalSchedule = await stored();
    const originalOffering = await CourseOffering.collection.findOne({ _id: offering._id });
    const originalTerm = await AcademicTerm.collection.findOne({ _id: winter._id });
    const changes = [
      ['unpublish', () => CourseOffering.collection.updateOne({ _id: offering._id }, { $set: { isPublished: false } })],
      ['delete', () => CourseOffering.collection.deleteOne({ _id: offering._id })],
      ['deadline', () => AcademicTerm.collection.updateOne({ _id: winter._id }, { $set: { advisingDeadline: new Date('2020-01-01') } })],
      ['missing GPA', () => Student.collection.updateOne({ _id: student._id }, { $set: { gpa: null } })],
      ['probation allowance', () => Student.collection.updateOne({ _id: student._id }, { $set: { gpa: 3.7 } })],
      ['candidate hours', () => Course.collection.updateOne({ _id: candidate._id }, { $set: { creditHours: 5 } })],
      ['unresolved selected hours', () => Course.collection.updateOne({ _id: selected._id }, { $set: { creditHours: null } })],
    ];
    for (const [name, mutate] of changes) {
      await StudentSchedule.collection.replaceOne({ _id: schedule._id }, originalSchedule);
      await CourseOffering.collection.replaceOne({ _id: offering._id }, originalOffering, { upsert: true });
      await AcademicTerm.collection.replaceOne({ _id: winter._id }, originalTerm);
      await Student.collection.updateOne({ _id: student._id }, { $set: { gpa: 2 } });
      await Course.collection.updateOne({ _id: candidate._id }, { $set: { creditHours: 3 } });
      await Course.collection.updateOne({ _id: selected._id }, { $set: { creditHours: 20 } });
      assert.equal(row(expect(await get(), 200)).canAdd, true, name);
      const original = StudentSchedule.updateOne;
      let afterExternalChange, writes = 0;
      const mock = t.mock.method(StudentSchedule, 'updateOne', async function (...args) {
        if (args[1]?.$addToSet?.selectedCourseIds) {
          writes++;
          // A separate API process can change these documents without sharing this process's mutex.
          await mutate();
          afterExternalChange = await snapshot(schedule._id);
        }
        return original.apply(this, args);
      });
      try {
        assert.match(expect(await add(), 409).message, /addition was rolled back/i, name);
        assert.equal(writes, 1, name);
        const saved = await stored();
        assert.deepEqual(saved.selectedCourseIds, originalSchedule.selectedCourseIds, name);
        assert.equal(saved.__v, 2, name);
        assert.ok(saved.updatedAt >= originalSchedule.updatedAt, name);
        assert.deepEqual(await snapshot(schedule._id), afterExternalChange, name);
        const dto = expect(await get(), 200);
        assert.equal(dto.draft.version, 2, name);
        assert.equal(row(dto)?.selected ?? false, false, name);
        assert.equal(dto.draft.selectedCreditHours, name === 'unresolved selected hours' ? null : 20, name);
      } finally {
        mock.mock.restore();
      }
    }
  });

  await t.test('failed conditional rollback reports manual review and preserves intervening schedule writes', async (t) => {
    const other = await makeCourse();
    const slot = await makeSlot(await offer(other));
    const originalSchedule = await stored();
    for (const [timing, change] of [
      ['rollback write', { selectedCourseIds: [candidate._id, other._id] }],
      ['rollback write', { slotIds: [slot._id] }],
      ['rollback write', { status: 'Ready for Student Review' }],
      ['rollback write', { __v: 2 }],
      ['after add', { selectedCourseIds: [candidate._id, other._id], __v: 2 }],
      ['after add', { selectedCourseIds: [candidate._id, other._id] }],
    ]) {
      await StudentSchedule.collection.replaceOne({ _id: schedule._id }, originalSchedule);
      await CourseOffering.collection.updateOne({ _id: offering._id }, { $set: { isPublished: true } });
      const original = StudentSchedule.updateOne;
      let afterIntervention, additions = 0, rollbacks = 0;
      const mock = t.mock.method(StudentSchedule, 'updateOne', async function (...args) {
        if (args[1]?.$addToSet?.selectedCourseIds) {
          additions++;
          await CourseOffering.collection.updateOne({ _id: offering._id }, { $set: { isPublished: false } });
          const result = await original.apply(this, args);
          if (timing === 'after add') {
            await StudentSchedule.collection.updateOne({ _id: schedule._id }, { $set: change });
            afterIntervention = await snapshot();
          }
          return result;
        } else if (args[1]?.$set?.selectedCourseIds) {
          rollbacks++;
          // Intervene after the rollback snapshot has been read, before its conditional write.
          if (timing === 'rollback write') {
            await StudentSchedule.collection.updateOne({ _id: schedule._id }, { $set: change });
            afterIntervention = await snapshot();
          }
        }
        return original.apply(this, args);
      });
      try {
        const body = expect(await add(), 409);
        assert.equal(additions, 1);
        if (timing === 'rollback write') assert.equal(rollbacks, 1);
        assert.ok(afterIntervention);
        assert.deepEqual(await snapshot(), afterIntervention, `Rollback must preserve the external ${timing} write`);
        assert.match(body.message, /Concurrent changes prevented rollback.*review the draft/i);
        const saved = await stored();
        assert.equal(saved.__v, change.__v ?? 1);
        assert.deepEqual(saved.selectedCourseIds, change.selectedCourseIds ?? [candidate._id]);
        for (const [field, value] of Object.entries(change)) assert.deepEqual(saved[field], value);
      } finally {
        mock.mock.restore();
      }
    }
  });
});
