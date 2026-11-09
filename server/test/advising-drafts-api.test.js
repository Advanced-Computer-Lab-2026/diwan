import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Student from '../models/student.js';
import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import Slot from '../models/slot.js';
import ScheduleTemplate from '../models/schedule-template.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import WalletTransaction from '../models/wallet-transaction.js';

const EXTRA_HOURS_UNAVAILABLE = 'Extra-hours activation is not integrated.';

// Req 73-74: hour summaries and resuming existing, immediately persisted drafts.
test('advising drafts API on isolated standalone MongoDB', { timeout: 120000 }, async (t) => {
  process.env.DOTENV_CONFIG_PATH = '/dev/null';
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  let server;
  t.after(async () => {
    try {
      if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    } finally {
      try { await mongoose.disconnect(); } finally { await mongo.stop(); }
    }
  });
  await mongoose.connect(mongo.getUri('advising_drafts_api_test'));
  const { default: app } = await import('../app.js');
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const staff = (name, extra = {}) => ({
    fullName: name, email: `saved-${name.toLowerCase().replaceAll(' ', '-')}@guc.edu.eg`,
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
    fullName: `Saved Student ${number}`, email: `saved${number}@student.guc.edu.eg`, passwordHash: 'isolated-test-only',
    studentId: `64-${61000 + number}`, studentType: 'Advising', major: 'CS', currentSemester: 8,
    gpa: 2, advisorId: assigned._id, walletBalance: 500, ...extra,
  });
  const [student, normal, unassigned] = await Student.create([
    studentData(1), studentData(2, { studentType: 'Normal' }), studentData(3, { advisorId: null }),
  ]);
  const originalStudent = await Student.collection.findOne({ _id: student._id });
  const instructor = await Instructor.create({ fullName: 'Saved Instructor', email: 'saved-instructor@guc.edu.eg' });
  let winter, spring, summer, nextWinter, closedWinter, candidate, offering, schedule;
  let sequence = 300;
  const makeCourse = (extra = {}) => Course.create({
    code: `CSEN ${++sequence}`, name: 'Saved draft course', creditHours: 3, type: 'core',
    studyPlan: [{ major: 'CS', semester: 3 }], offeringSeasons: ['Winter', 'Summer'],
    prerequisites: [], createdBy: admin._id, ...extra,
  });
  const offer = (course, term = winter) => CourseOffering.create({
    courseId: course._id, termId: term._id, instructorIds: [instructor._id],
    eligibleGroups: [{ major: 'CS', semester: 8 }], isPublished: true, createdBy: admin._id,
  });
  const makeSlot = (source, extra = {}) => Slot.create({
    offeringId: source._id, type: 'Lecture', groupNumber: 1,
    sessions: [{ day: 'Sunday', startTime: '08:00', endTime: '10:00', room: 'Saved B1' }],
    maxCapacity: 30, assignedCount: 7, ...extra,
  });
  const makeSchedule = (extra = {}) => StudentSchedule.create({
    studentId: student._id, termId: winter._id, selectedCourseIds: [], slotIds: [], status: 'Draft', ...extra,
  });
  const stored = (target = schedule) => StudentSchedule.collection.findOne({ _id: target._id });
  const snapshot = async () => {
    const collections = await mongoose.connection.db.listCollections().toArray();
    return Promise.all(collections.sort((left, right) => left.name.localeCompare(right.name))
      .map(async ({ name }) => [name, await mongoose.connection.db.collection(name).find().sort({ _id: 1 }).toArray()]));
  };
  const request = async (method, path, actor = advisor, body, token) => {
    const before = method === 'GET' ? await snapshot() : null;
    const response = await fetch(`${base}${path}`, {
      method, signal: AbortSignal.timeout(15000),
      headers: {
        ...(actor || token ? { Cookie: `token=${token ?? jwt.sign({ id: String(actor._id), tokenVersion: 0 }, process.env.JWT_SECRET)}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    const result = { status: response.status, body: response.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : text };
    if (before) assert.deepEqual(await snapshot(), before, `${method} ${path} must not change any application document`);
    return result;
  };
  const path = (target = student) => `/api/saved-drafts/students/${encodeURIComponent(target.studentId)}`;
  const list = (actor = advisor, target = student) => request('GET', path(target), actor);
  const eligible = (term = winter, actor = advisor, target = student) =>
    request('GET', `/api/eligible-courses/students/${target.studentId}?termId=${term._id}`, actor);
  const mutate = (method, course = candidate, version = 0, term = winter, actor = advisor) =>
    request(method, `/api/schedules/students/${student.studentId}/courses`, actor, {
      termId: String(term._id), courseId: String(course._id), version,
    });
  const expect = (response, status = 200) => {
    assert.equal(response.status, status, JSON.stringify(response.body));
    return response.body;
  };
  const termDto = (term) => ({ id: String(term._id), season: term.season, academicYear: term.academicYear });
  const itemDto = (saved, term = winter, extra = {}) => ({
    id: String(saved._id), status: 'Draft', term: term ? termDto(term) : null,
    version: saved.__v, lastSavedAt: saved.updatedAt.toISOString(), canEdit: true, editBlockingReasons: [], ...extra,
  });
  const listDto = (items, target = student) => ({
    student: { studentId: target.studentId, fullName: target.fullName }, items,
  });
  const assertHours = (dto, selected, allowed, required) => {
    const {
      selectedCreditHours, allowedCreditHours, remainingCreditHours, extraCreditHoursRequired,
      activatedExtraCreditHours, extraHoursUnavailableReason,
    } = dto.draft;
    assert.deepEqual({
      selectedCreditHours, allowedCreditHours, remainingCreditHours, extraCreditHoursRequired,
      activatedExtraCreditHours, extraHoursUnavailableReason,
    }, {
      selectedCreditHours: selected, allowedCreditHours: allowed,
      remainingCreditHours: selected === null || allowed === null ? null : Math.max(0, allowed - selected),
      extraCreditHoursRequired: required, activatedExtraCreditHours: null, extraHoursUnavailableReason: EXTRA_HOURS_UNAVAILABLE,
    });
  };

  t.beforeEach(async () => {
    await Promise.all([
      AcademicRecord, AcademicTerm, Course, CourseOffering, Slot, ScheduleTemplate, StudentSchedule,
      StudentWorkflowEvent, WalletTransaction,
    ].map((Model) => Model.deleteMany({})));
    await Student.collection.replaceOne({ _id: student._id }, originalStudent);
    const term = (season, academicYear, start, end) => ({
      season, academicYear, termStart: start, termEnd: end, teachingStart: start, teachingEnd: end,
      advisingDeadline: start, swapDeadline: end, createdBy: admin._id,
    });
    [winter, spring, summer, nextWinter, closedWinter] = await AcademicTerm.create([
      term('Winter', '2035/2036', '2035-09-01', '2036-01-31'),
      term('Spring', '2035/2036', '2036-02-01', '2036-06-30'),
      term('Summer', '2035/2036', '2036-07-01', '2036-08-31'),
      term('Winter', '2036/2037', '2036-09-01', '2037-01-31'),
      term('Winter', '2020/2021', '2020-09-01', '2021-01-31'),
    ]);
    candidate = await makeCourse();
    offering = await offer(candidate);
    schedule = await makeSchedule();
  });

  await t.test('requires an active authenticated advisor member or coordinator, never students or administrators', async () => {
    for (const [actor, status] of [
      [null, 401], [admin, 403], [student, 403], [normal, 403], [outside, 403],
      [inactive, 401], [inactiveCoordinator, 401],
    ]) expect(await list(actor), status);
    for (const token of [
      'not-a-jwt', jwt.sign({ id: String(advisor._id), exp: 1 }, process.env.JWT_SECRET),
      jwt.sign({ id: String(advisor._id), tokenVersion: 1 }, process.env.JWT_SECRET),
      jwt.sign({ id: String(new mongoose.Types.ObjectId()) }, process.env.JWT_SECRET),
    ]) expect(await request('GET', path(), null, undefined, token), 401);
    expect(await list(advisor));
    expect(await list(coordinator));
  });

  await t.test('keeps the canonical all-advising-students scope across advisors and unassigned students', async () => {
    assert.notEqual(String(student.advisorId), String(advisor._id));
    const other = await makeSchedule({ studentId: unassigned._id });
    for (const actor of [advisor, assigned, coordinator]) {
      for (const [target, saved] of [[student, schedule], [unassigned, other]]) {
        assert.deepEqual(expect(await list(actor, target)), listDto([itemDto(await stored(saved))], target));
      }
    }
  });

  await t.test('validates the public student URL and returns ordinary 404s for absent and Normal students', async () => {
    for (const studentId of ['not-an-id', String(student._id), '64-61001-extra', '{"$ne":null}']) {
      expect(await list(advisor, { studentId }), 400);
    }
    for (const target of [{ studentId: '64-99999' }, normal]) {
      assert.deepEqual(expect(await list(advisor, target), 404), { message: 'Advising student not found', code: 'ERROR' });
    }
  });

  await t.test('an absent schedule returns an empty list and null persistence metadata without creating a draft', async () => {
    await StudentSchedule.deleteMany({});
    assert.deepEqual(expect(await list()), listDto([]));
    const dto = expect(await eligible());
    assert.equal(dto.draft.id, null);
    assert.equal(dto.draft.lastSavedAt, null);
    assert.equal(dto.draft.status, null);
    assert.equal(dto.draft.version, null);
    assert.equal(dto.draft.canAdd, false);
    assert.equal(dto.draft.canRemove, false);
    assertHours(dto, 0, 24, 0);
    const before = await snapshot();
    expect(await mutate('POST'), 409);
    assert.deepEqual(await snapshot(), before);
    assert.equal(await StudentSchedule.countDocuments(), 0);
  });

  await t.test('lists only the target student Draft records, not review-ready, processed or foreign drafts', async () => {
    await makeSchedule({ termId: spring._id, status: 'Ready for Student Review' });
    await makeSchedule({ termId: summer._id, status: 'Processed' });
    await makeSchedule({ studentId: unassigned._id, termId: nextWinter._id });
    assert.deepEqual(expect(await list()), listDto([itemDto(await stored())]));
  });

  await t.test('preserves exact multi-year Winter, Spring and Summer identities and orders by saved time then id', async () => {
    const springDraft = await makeSchedule({ _id: new mongoose.Types.ObjectId('000000000000000000000002'), termId: spring._id });
    const summerDraft = await makeSchedule({ _id: new mongoose.Types.ObjectId('000000000000000000000001'), termId: summer._id });
    const nextDraft = await makeSchedule({ termId: nextWinter._id });
    const closedDraft = await makeSchedule({ termId: closedWinter._id });
    for (const [target, updatedAt] of [
      [schedule, '2026-01-01T12:00:00Z'], [springDraft, '2026-03-01T12:00:00Z'],
      [summerDraft, '2026-03-01T12:00:00Z'], [nextDraft, '2026-02-01T12:00:00Z'], [closedDraft, '2025-01-01T12:00:00Z'],
    ]) await StudentSchedule.collection.updateOne({ _id: target._id }, { $set: { updatedAt: new Date(updatedAt) } });
    assert.deepEqual(expect(await list()), listDto([
      itemDto(await stored(summerDraft), summer), itemDto(await stored(springDraft), spring),
      itemDto(await stored(nextDraft), nextWinter), itemDto(await stored()),
      itemDto(await stored(closedDraft), closedWinter, {
        canEdit: false, editBlockingReasons: ['The advising period is closed. This draft remains available to view.'],
      }),
    ]));
    for (const [target, term] of [[schedule, winter], [springDraft, spring], [summerDraft, summer], [nextDraft, nextWinter]]) {
      const dto = expect(await eligible(term));
      assert.equal(dto.draft.id, String(target._id));
      assert.deepEqual(dto.term, termDto(term));
    }
  });

  await t.test('orders mixed Date, ISO-string and invalid save metadata by normalized time, id ties and unknowns last', async () => {
    const springDraft = await makeSchedule({ _id: new mongoose.Types.ObjectId('000000000000000000000002'), termId: spring._id });
    const summerDraft = await makeSchedule({ _id: new mongoose.Types.ObjectId('000000000000000000000001'), termId: summer._id });
    const nextDraft = await makeSchedule({ _id: new mongoose.Types.ObjectId('000000000000000000000004'), termId: nextWinter._id });
    const closedDraft = await makeSchedule({ _id: new mongoose.Types.ObjectId('000000000000000000000003'), termId: closedWinter._id });
    const expected = [];
    // BSON type order differs from chronological order when persisted timestamp types are mixed.
    for (const [target, term, updatedAt, lastSavedAt] of [
      [summerDraft, summer, new Date('2026-03-01T10:00:00Z'), '2026-03-01T10:00:00.000Z'],
      [springDraft, spring, '2026-03-01T12:00:00+02:00', '2026-03-01T10:00:00.000Z'],
      [schedule, winter, new Date('2026-02-01T12:00:00Z'), '2026-02-01T12:00:00.000Z'],
      [closedDraft, closedWinter, 'invalid', null],
      [nextDraft, nextWinter, false, null],
    ]) {
      await StudentSchedule.collection.updateOne({ _id: target._id }, { $set: { updatedAt } });
      const saved = await stored(target);
      expected.push({
        id: String(saved._id), status: 'Draft', term: termDto(term), version: saved.__v, lastSavedAt,
        canEdit: term !== closedWinter,
        editBlockingReasons: term === closedWinter
          ? ['The advising period is closed. This draft remains available to view.'] : [],
      });
      const dto = expect(await eligible(term));
      assert.equal(dto.draft.id, String(saved._id));
      assert.equal(dto.draft.lastSavedAt, lastSavedAt);
    }
    for (const actor of [advisor, coordinator]) assert.deepEqual(expect(await list(actor)), listDto(expected));
  });

  await t.test('the Cairo deadline day is inclusive; closed and unknown deadlines retain readable drafts', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-09T21:59:59Z') });
    await AcademicTerm.collection.updateOne({ _id: winter._id }, { $set: { advisingDeadline: new Date('2026-11-09T00:00:00Z') } });
    assert.deepEqual(expect(await list()), listDto([itemDto(await stored())]));
    assert.equal(expect(await eligible()).draft.canAdd, true);
    t.mock.timers.setTime(Date.parse('2026-11-09T22:00:00Z'));
    let item = expect(await list()).items[0];
    assert.equal(item.canEdit, false);
    assert.match(item.editBlockingReasons.join(' '), /closed.*available to view/i);
    assert.equal(expect(await eligible()).draft.canAdd, false);
    for (const advisingDeadline of [undefined, null, 'invalid', false, 0, Date.parse('2035-09-01T00:00:00Z')]) {
      await AcademicTerm.collection.updateOne({ _id: winter._id }, advisingDeadline === undefined
        ? { $unset: { advisingDeadline: '' } } : { $set: { advisingDeadline } });
      item = expect(await list()).items[0];
      assert.equal(item.id, String(schedule._id));
      assert.deepEqual(item.term, termDto(winter));
      assert.equal(item.canEdit, false);
      assert.match(item.editBlockingReasons.join(' '), /valid advising deadline/i);
      assert.deepEqual(item.editBlockingReasons, ['A valid advising deadline is required.']);
    }
  });

  await t.test('deleted, absent and malformed persisted term references stay listed with null terms, not 500s', async () => {
    for (const termId of [new mongoose.Types.ObjectId(), undefined, null, 'bad', { broken: true }, []]) {
      await StudentSchedule.collection.updateOne({ _id: schedule._id }, termId === undefined
        ? { $unset: { termId: '' } } : { $set: { termId } });
      assert.deepEqual(expect(await list()), listDto([itemDto(await stored(), null, {
        canEdit: false, editBlockingReasons: ['The saved academic term is not available.'],
      })]));
    }
    await StudentSchedule.collection.updateOne({ _id: schedule._id }, { $set: { termId: String(winter._id).toUpperCase() } });
    assert.deepEqual(expect(await list()), listDto([itemDto(await stored())]));
    await AcademicTerm.deleteOne({ _id: winter._id });
    const item = expect(await list()).items[0];
    assert.equal(item.term, null);
    assert.equal(item.canEdit, false);
    assert.equal(await StudentSchedule.countDocuments(), 1);
  });

  await t.test('missing or invalid revisions are unavailable for editing but never erase or hide saved drafts', async () => {
    for (const __v of [undefined, null, '0', -1, 0.5, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1]) {
      await StudentSchedule.collection.updateOne({ _id: schedule._id }, __v === undefined
        ? { $unset: { __v: '' } } : { $set: { __v } });
      assert.deepEqual(expect(await list()), listDto([itemDto(await stored(), winter, {
        version: null, canEdit: false, editBlockingReasons: ['The stored schedule version must be repaired before editing.'],
      })]));
      const dto = expect(await eligible());
      assert.equal(dto.draft.id, String(schedule._id));
      assert.equal(dto.draft.version, null);
      assert.equal(dto.draft.canAdd, false);
      assert.equal(dto.draft.canRemove, false);
    }
    await StudentSchedule.collection.updateOne({ _id: schedule._id }, { $set: { __v: Number.MAX_SAFE_INTEGER - 1 } });
    assert.deepEqual(expect(await list()), listDto([itemDto(await stored())]));
  });

  await t.test('returns stored Date and valid scalar string timestamps as UTC, never inventing a last-saved time', async () => {
    for (const updatedAt of [new Date('2026-01-02T10:34:56.789Z'), '2026-01-02T12:34:56.789+02:00']) {
      await StudentSchedule.collection.updateOne({ _id: schedule._id }, { $set: { updatedAt } });
      assert.equal(expect(await list()).items[0].lastSavedAt, '2026-01-02T10:34:56.789Z');
      assert.equal(expect(await eligible()).draft.lastSavedAt, '2026-01-02T10:34:56.789Z');
    }
    const invalidDates = [undefined, null, 'invalid', {}, [], false, 0,
      '2026-02-29T10:00:00Z', '2026-02-30T10:00:00Z', '2026-04-31T10:00:00+02:00'];
    const results = [];
    for (const updatedAt of invalidDates) {
      await StudentSchedule.collection.updateOne({ _id: schedule._id }, updatedAt === undefined
        ? { $unset: { updatedAt: '' } } : { $set: { updatedAt } });
      results.push({
        persisted: JSON.stringify(updatedAt) ?? 'missing',
        listLastSavedAt: expect(await list()).items[0].lastSavedAt,
        eligibleLastSavedAt: expect(await eligible()).draft.lastSavedAt,
      });
    }
    assert.deepEqual(results, invalidDates.map((updatedAt) => ({
      persisted: JSON.stringify(updatedAt) ?? 'missing', listLastSavedAt: null, eligibleLastSavedAt: null,
    })));
  });

  await t.test('uses strict resource allowlists and leaves all documents, counters, finances and history untouched', async () => {
    const slot = await makeSlot(offering);
    const template = await ScheduleTemplate.create({
      termId: winter._id, major: 'CS', semester: 8, studyGroup: 1, slotIds: [slot._id], createdBy: coordinator._id,
    });
    await StudentSchedule.updateOne({ _id: schedule._id }, { $set: {
      slotIds: [slot._id], selectedCourseIds: [candidate._id], templateId: template._id,
    } });
    await Student.updateOne({ _id: student._id }, { $push: { advisorHistory: {
      advisorId: assigned._id, assignedBy: coordinator._id, assignedAt: new Date('2026-01-01T12:00:00Z'),
    } } });
    await Student.collection.updateOne({ _id: student._id }, { $set: { resetOtpHash: 'private-reset-hash', tokenVersion: 7 } });
    await WalletTransaction.create({ studentId: student._id, type: 'debit', amount: 20, reference: 'Private wallet history', balanceAfter: 500 });
    await StudentWorkflowEvent.create({ studentId: student._id, termId: winter._id, scope: 'validation', state: 'Valid' });
    const before = await snapshot();
    const dto = expect(await list());
    assert.deepEqual(dto, listDto([itemDto(await stored())]));
    assert.deepEqual(expect(await list(coordinator)), dto);
    const view = expect(await eligible());
    assert.deepEqual(view.student, { studentId: student.studentId, fullName: student.fullName, major: 'CS', currentSemester: 8 });
    assert.deepEqual(Object.keys(view.draft).sort(), [
      'id', 'lastSavedAt', 'status', 'version', 'canAdd', 'blockingReasons', 'selectedCreditHours',
      'allowedCreditHours', 'remainingCreditHours', 'extraCreditHoursRequired', 'activatedExtraCreditHours',
      'extraHoursUnavailableReason', 'canRemove', 'removalBlockingReasons',
    ].sort());
    assert.deepEqual(await snapshot(), before);
  });

  await t.test('Add and Remove immediately persist incomplete slotless drafts and resume the same id, version and timestamp', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-09T12:00:00Z') });
    await StudentSchedule.collection.updateOne({ _id: schedule._id }, { $set: { updatedAt: new Date('2026-01-01T12:00:00Z') } });
    const before = await snapshot();
    const original = await stored();
    for (const [method, version, expectedIds] of [['POST', 1, [candidate._id]], ['DELETE', 2, []]]) {
      t.mock.timers.setTime(Date.parse('2026-11-09T12:00:00Z') + version * 1000);
      const dto = expect(await mutate(method, candidate, version - 1));
      const saved = await stored();
      assert.equal(dto.draft.id, String(original._id));
      assert.equal(dto.draft.lastSavedAt, saved.updatedAt.toISOString());
      assert.equal(dto.draft.version, saved.__v);
      assert.equal(saved.__v, version);
      assert.equal(saved.updatedAt.getTime(), Date.now());
      assert.equal(saved.status, 'Draft');
      assert.deepEqual(saved.slotIds, []);
      assert.deepEqual(saved.selectedCourseIds, expectedIds);
      assert.deepEqual(expect(await list(coordinator)), listDto([itemDto(saved)]));
      assert.deepEqual(expect(await eligible(winter, coordinator)), dto);
      expect(await request('GET', `/api/schedules/me?termId=${winter._id}`, student), 404);
      const expected = before.find(([name]) => name === StudentSchedule.collection.name)[1].find(({ _id }) => String(_id) === String(schedule._id));
      Object.assign(expected, { selectedCourseIds: expectedIds, __v: version, updatedAt: saved.updatedAt });
      assert.deepEqual(await snapshot(), before);
    }
    assert.equal(await StudentSchedule.countDocuments(), 1);
    assert.equal(await StudentWorkflowEvent.countDocuments(), 0);
    assert.equal(await WalletTransaction.countDocuments(), 0);
  });

  await t.test('missing mandatory courses block Add, not reading or resuming an existing Draft', async () => {
    const mandatory = await makeCourse();
    await AcademicRecord.create({
      studentId: student._id, courseId: mandatory._id, result: 'failed', grade: 'F', academicYear: '2025/2026', season: 'Winter',
    });
    assert.deepEqual(expect(await list()), listDto([itemDto(await stored())]));
    const dto = expect(await eligible());
    assert.equal(dto.draft.canAdd, false);
    assert.match(dto.draft.blockingReasons.join(' '), /mandatory.*selected/i);
    const before = await snapshot();
    expect(await mutate('POST'), 409);
    assert.deepEqual(await snapshot(), before);
  });

  await t.test('unknown GPA and invalid semesters yield null ordinary allowance and extra requirement without hiding drafts', async () => {
    await StudentSchedule.updateOne({ _id: schedule._id }, { $set: { selectedCourseIds: [candidate._id] } });
    for (const values of [
      ...[undefined, null, '2', false, NaN, Infinity, 0.69, 5.01].map((gpa) => ({ gpa, currentSemester: 8 })),
      ...[null, '8', 1, 2, 3.5, 0].map((currentSemester) => ({ gpa: 2, currentSemester })),
    ]) {
      await Student.collection.updateOne({ _id: student._id }, { $set: {
        currentSemester: values.currentSemester, gpa: values.gpa ?? null,
      } });
      if (values.gpa === undefined) await Student.collection.updateOne({ _id: student._id }, { $unset: { gpa: '' } });
      assert.deepEqual(expect(await list()), listDto([itemDto(await stored())]));
      const dto = expect(await eligible());
      assertHours(dto, 3, null, null);
      assert.equal(dto.draft.canAdd, false);
      assert.ok(dto.draft.blockingReasons.length > 0);
    }
  });

  await t.test('ordinary extra hours use the effective allowance and preserve selected, remaining and existing Add gates at boundaries', async () => {
    await StudentSchedule.updateOne({ _id: schedule._id }, { $set: { selectedCourseIds: [candidate._id] } });
    for (const [currentSemester, gpa, selected, allowed, required] of [
      [3, 0.7, 35, 34, 1], [4, 2, 35, 34, 1], [5, 2, 31, 30, 1], [6, 2, 31, 30, 1],
      [7, 2, 29, 28, 1], [8, 2, 23, 24, 0], [8, 2, 24, 24, 0], [8, 2, 25, 24, 1],
      [9, 2, 25, 24, 1], [5, 3.7, 22, 23, 0], [5, 3.7, 23, 23, 0], [5, 3.7, 24, 23, 1],
      [7, 3.7, 22, 21, 1], [8, 3.69, 24, 24, 0], [8, 5, 19, 18, 1],
    ]) {
      await Student.collection.updateOne({ _id: student._id }, { $set: { currentSemester, gpa } });
      await Course.collection.updateOne({ _id: candidate._id }, { $set: { creditHours: selected } });
      const dto = expect(await eligible());
      assertHours(dto, selected, allowed, required);
      assert.equal(dto.draft.canAdd, selected < allowed);
      assert.deepEqual(expect(await list()), listDto([itemDto(await stored())]));
    }
  });

  await t.test('all Bachelor companion hours require extra hours even when twelve selected hours fit below twenty-four', async () => {
    const humanity = await makeCourse({ code: 'DE 101', type: 'huma', creditHours: 6 });
    await offer(humanity);
    await Course.updateOne({ _id: candidate._id }, { $set: { creditHours: 6 } });
    await StudentSchedule.updateOne({ _id: schedule._id }, { $set: {
      selectedCourseIds: [candidate._id, humanity._id],
      bachelorProject: { selectedBy: advisor._id, selectedAt: new Date('2026-01-01T12:00:00Z') },
    } });
    for (const gpa of [2, null]) {
      await Student.collection.updateOne({ _id: student._id }, { $set: { gpa } });
      const dto = expect(await eligible());
      assert.equal(dto.bachelorProjectSelected, true);
      assertHours(dto, 12, gpa === null ? null : 24, 12);
      assert.equal(dto.draft.canAdd, false);
      assert.ok(dto.courses.every(({ requiresExtraHours, canAdd }) => requiresExtraHours && !canAdd));
      assert.match(dto.draft.blockingReasons.join(' '), /financial settlement.*activation is unavailable/i);
      assert.deepEqual(expect(await list()), listDto([itemDto(await stored())]));
    }
  });

  await t.test('hour totals deduplicate the explicit and slot-derived union across duplicate selections and teaching components', async () => {
    const other = await makeCourse({ creditHours: 18 });
    await Course.updateOne({ _id: candidate._id }, { $set: { creditHours: 10 } });
    const lecture = await makeSlot(offering);
    const tutorial = await makeSlot(offering, { type: 'Tutorial', lectureGroup: 1 });
    const otherSlot = await makeSlot(await offer(other));
    await StudentSchedule.updateOne({ _id: schedule._id }, { $set: {
      selectedCourseIds: [candidate._id, candidate._id], slotIds: [lecture._id, tutorial._id, lecture._id, otherSlot._id],
    } });
    const dto = expect(await eligible());
    assertHours(dto, 28, 24, 4);
    assert.equal(dto.selectedCourses.length, 2);
    assert.deepEqual(dto.selectedCourses.map(({ assignedSlotCount }) => assignedSlotCount), [2, 1]);
    assert.equal(dto.draft.canAdd, false);
    assert.deepEqual(expect(await list()), listDto([itemDto(await stored())]));
  });

  await t.test('unresolved selection references or invalid course hours produce null required hours, never a fabricated zero', async () => {
    const original = await stored();
    for (const kind of ['unknown course', 'missing slot', 'invalid hours']) {
      await StudentSchedule.collection.replaceOne({ _id: schedule._id }, {
        ...original,
        selectedCourseIds: kind === 'unknown course' ? [new mongoose.Types.ObjectId()] : kind === 'invalid hours' ? [candidate._id] : [],
        slotIds: kind === 'missing slot' ? [new mongoose.Types.ObjectId()] : [],
      });
      if (kind === 'invalid hours') await Course.collection.updateOne({ _id: candidate._id }, { $set: { creditHours: -1 } });
      const dto = expect(await eligible());
      assertHours(dto, null, 24, null);
      assert.equal(dto.draft.canAdd, false);
      assert.deepEqual(expect(await list()), listDto([itemDto(await stored())]));
    }
  });

  await t.test('activation always remains null despite wallet funds, payment history, deferral events and fake persisted approvals', async () => {
    await Course.updateOne({ _id: candidate._id }, { $set: { creditHours: 27 } });
    await StudentSchedule.collection.updateOne({ _id: schedule._id }, { $set: {
      selectedCourseIds: [candidate._id], extraHoursApproved: true, extraHoursPaid: true, activatedExtraCreditHours: 10,
      approvedExtraHours: { status: 'Approved', creditHours: 10 },
    } });
    await Student.collection.updateOne({ _id: student._id }, { $set: {
      walletBalance: 100000, activatedExtraCreditHours: 10, extraHoursApproved: true, extraHoursPaid: true,
    } });
    await WalletTransaction.create([
      { studentId: student._id, type: 'credit', amount: 10000, reference: 'Extra hours funds', balanceAfter: 110000 },
      { studentId: student._id, type: 'debit', amount: 10000, reference: 'Extra hours payment', balanceAfter: 100000 },
    ]);
    await StudentWorkflowEvent.create({
      studentId: student._id, termId: winter._id, scope: 'paymentChoice', referenceId: String(new mongoose.Types.ObjectId()),
      state: 'Deferred to Next Installment',
    });
    const before = await snapshot();
    for (const actor of [advisor, coordinator]) {
      const dto = expect(await eligible(winter, actor));
      assertHours(dto, 27, 24, 3);
      assert.equal(dto.draft.canAdd, false);
      assert.deepEqual(expect(await list(actor)), listDto([itemDto(await stored())]));
    }
    assert.deepEqual(await snapshot(), before);
  });
});
