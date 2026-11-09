import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet, MongoMemoryServer } from 'mongodb-memory-server';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Student from '../models/student.js';
import Course from '../models/course.js';
import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import CourseOffering from '../models/course-offering.js';
import Slot from '../models/slot.js';
import StudentSchedule from '../models/student-schedule.js';
import scheduleRoutes from '../routes/schedule-routes.js';
import slotAssignmentRoutes from '../routes/slot-assignment-routes.js';
import { loadAdvisingDraft } from '../services/advising-draft.js';

const expect = (response, status = 200) => {
  assert.equal(response.status, status, JSON.stringify(response.body));
  return response.body;
};

// Req 75-78: every connection is created here, against an ephemeral isolated deployment.
const fixture = async (t, replicaSet) => {
  process.env.NODE_ENV = 'test';
  process.env.DOTENV_CONFIG_PATH = '/dev/null';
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
  await mongoose.connect(mongo.getUri('slot_assignments_isolated_test'));
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));
  const app = express();
  app.use(express.json(), cookieParser());
  app.use('/api/slot-assignments', slotAssignmentRoutes);
  app.use('/api/schedules', scheduleRoutes);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const staff = (name, extra = {}) => ({ fullName: name, email: `slots-${name.replaceAll(' ', '-')}@guc.edu.eg`, passwordHash: 'isolated-test-only', ...extra });
  const admin = await Admin.create(staff('admin'));
  const advisor = await Advisor.create(staff('advisor', { inAdvisingSystem: true }));
  const removed = await Advisor.create(staff('removed'));
  const inactive = await Advisor.create(staff('inactive', { inAdvisingSystem: true, isActive: false }));
  const coordinator = await Coordinator.create(staff('coordinator'));
  const [student, other, normal] = await Student.create([1, 2, 3].map((number) => ({
    ...staff(`student${number}`), email: `slots-student${number}@student.guc.edu.eg`,
    studentId: `64-7100${number}`, studentType: number === 3 ? 'Normal' : 'Advising',
    major: 'CS', currentSemester: 8, gpa: 2, advisorId: null,
  })));
  const f = { admin, advisor, removed, inactive, coordinator, student, other, normal };
  let sequence = 100;
  f.makeCourse = (extra = {}) => Course.create({
    code: `CSEN ${++sequence}`, name: 'Slot assignment course', creditHours: 3, lectureHours: 2, tutorialHours: 2, labHours: 2,
    type: 'core', studyPlan: [{ major: 'CS', semester: 3 }], offeringSeasons: ['Winter'], prerequisites: [], createdBy: admin._id, ...extra,
  });
  f.offer = (course, extra = {}) => CourseOffering.create({
    courseId: course._id, termId: f.term._id, instructorIds: [new mongoose.Types.ObjectId()],
    eligibleGroups: [{ major: 'CS', semester: 8 }], isPublished: true, createdBy: admin._id, ...extra,
  });
  f.makeSlot = (extra = {}, offering = f.offering) => Slot.create({
    offeringId: offering._id, type: 'Lecture', groupNumber: 1, maxCapacity: 2, assignedCount: 0,
    sessions: [{ day: 'Sunday', startTime: '08:00', endTime: '10:00', room: 'B1' }], ...extra,
  });
  f.makeSchedule = (target = student, extra = {}) => StudentSchedule.create({
    studentId: target._id, termId: f.term._id, status: 'Draft', selectedCourseIds: [f.course._id], slotIds: [], ...extra,
  });
  f.path = (course = f.course, target = student) => `/api/slot-assignments/students/${target.studentId}/courses/${course._id}`;
  f.call = async (method, path, body, actor = advisor) => {
    const response = await fetch(`${base}${path}`, {
      method, signal: AbortSignal.timeout(20000),
      headers: {
        ...(actor ? { Cookie: `token=${jwt.sign({ id: String(actor._id), tokenVersion: 0 }, process.env.JWT_SECRET)}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  };
  f.get = (course = f.course, target = student, actor = advisor) => f.call('GET', `${f.path(course, target)}?termId=${f.term._id}`, undefined, actor);
  f.body = async (slot = f.lecture, target = student, extra = {}) => {
    const view = expect(await f.get(f.course, target));
    const group = view.groups.find(({ id }) => id === String(slot._id));
    return { termId: String(f.term._id), version: view.workspace.draft.version, slotId: String(slot._id), definitionToken: group.definitionToken, ...extra };
  };
  f.write = async (method = 'POST', slot = f.lecture, extra = {}, target = student, actor = advisor) =>
    f.call(method, f.path(f.course, target), await f.body(slot, target, extra), actor);
  f.assignStored = async (slots, target = student) => {
    await StudentSchedule.updateOne({ studentId: target._id, termId: f.term._id }, { $set: { slotIds: slots.map(({ _id }) => _id) } });
    for (const slot of slots) await Slot.updateOne({ _id: slot._id }, { $inc: { assignedCount: 1 } });
  };
  f.record = (course = f.course, result = 'failed', extra = {}) => AcademicRecord.create({
    studentId: student._id, courseId: course._id, academicYear: '2034/2035', season: 'Winter',
    result, grade: ['passed', 'failed'].includes(result) ? 'F' : null, ...extra,
  });
  f.saved = () => StudentSchedule.collection.findOne({ _id: f.schedule._id });
  f.count = async (slot = f.lecture) => (await Slot.findById(slot._id).lean()).assignedCount;
  f.snapshot = async () => {
    const collections = await mongoose.connection.db.listCollections().toArray();
    const result = [];
    for (const { name } of collections.sort((a, b) => a.name.localeCompare(b.name))) {
      result.push([name, await mongoose.connection.db.collection(name).find().sort({ _id: 1 }).toArray()]);
    }
    return result;
  };
  t.beforeEach(async () => {
    for (const Model of [AcademicRecord, AcademicTerm, CourseOffering, Slot, StudentSchedule, Course]) await Model.deleteMany({});
    await Student.updateMany({}, { $set: { major: 'CS', currentSemester: 8, gpa: 2 } });
    f.term = await AcademicTerm.create({
      season: 'Winter', academicYear: '2035/2036', termStart: '2035-09-01', termEnd: '2036-01-31',
      teachingStart: '2035-09-01', teachingEnd: '2036-01-31', advisingDeadline: '2035-09-01', swapDeadline: '2036-01-31', createdBy: admin._id,
    });
    f.course = await f.makeCourse();
    f.offering = await f.offer(f.course);
    f.schedule = await f.makeSchedule();
    f.lecture = await f.makeSlot();
    f.second = await f.makeSlot({ groupNumber: 2 });
    f.tutorial = await f.makeSlot({ type: 'Tutorial', lectureGroup: 1, sessions: [{ day: 'Monday', startTime: '10:00', endTime: '12:00', room: 'B2' }] });
    f.lab = await f.makeSlot({ type: 'Lab', lectureGroup: 1, sessions: [{ day: 'Tuesday', startTime: '10:00', endTime: '12:00', room: 'B3' }] });
  });
  return f;
};

test('slot assignments on an isolated replica set', { timeout: 180000 }, async (t) => {
  const f = await fixture(t, true);

  await t.test('GET exactly wraps the unchanged workspace and allowlists group metadata without writes', async () => {
    const before = await f.snapshot();
    const view = expect(await f.get());
    assert.deepEqual(view.workspace, (await loadAdvisingDraft(f.student.studentId, f.term._id, { transactionsSupported: true })).view);
    assert.deepEqual(Object.keys(view).sort(), ['workspace', 'course', 'transactionsSupported', 'blockingReasons', 'groups'].sort());
    assert.deepEqual(view.course, { id: String(f.course._id), code: f.course.code, name: f.course.name, selected: true, requiredTypes: ['Lecture', 'Tutorial', 'Lab'] });
    assert.equal(view.transactionsSupported, true);
    assert.deepEqual(view.blockingReasons, []);
    assert.deepEqual(view.groups[0], {
      id: String(f.lecture._id), type: 'Lecture', groupNumber: 1, lectureGroup: null,
      sessions: [{ day: 'Sunday', startTime: '08:00', endTime: '10:00', room: 'B1' }],
      maxCapacity: 2, assignedCount: 0, remainingCapacity: 2, assigned: false, currentSlotId: null,
      definitionToken: view.groups[0].definitionToken, canAssign: true, canChange: false, canRemove: false,
      blockingReasons: [], removalBlockingReasons: ['This group is not assigned in the draft.'],
    });
    assert.match(view.groups[0].definitionToken, /^[a-f\d]{64}$/);
    assert.deepEqual(await f.snapshot(), before);
  });

  await t.test('assign, change and remove persist one seat with returned CAS versions and retain selection', async () => {
    const assigned = expect(await f.write());
    assert.equal(assigned.workspace.draft.version, 1);
    assert.equal(await f.count(), 1);
    assert.deepEqual((await f.saved()).slotIds.map(String), [String(f.lecture._id)]);
    const own = assigned.groups.find(({ assigned }) => assigned);
    assert.equal(own.canAssign, false);
    assert.equal(own.canChange, false);
    assert.equal(own.canRemove, true);
    assert.equal(own.currentSlotId, own.id);
    assert.equal(assigned.groups.find(({ id }) => id === String(f.second._id)).canChange, true);
    const changed = expect(await f.write('PATCH', f.second, { currentSlotId: String(f.lecture._id) }, f.student, f.coordinator));
    assert.equal(changed.workspace.draft.version, 2);
    assert.equal(await f.count(), 0);
    assert.equal(await f.count(f.second), 1);
    const removed = expect(await f.write('DELETE', f.second));
    assert.equal(removed.workspace.draft.version, 3);
    assert.equal(await f.count(f.second), 0);
    assert.deepEqual((await f.saved()).slotIds, []);
    assert.deepEqual((await f.saved()).selectedCourseIds.map(String), [String(f.course._id)]);
    assert.equal(removed.course.selected, true);
    assert.deepEqual(expect(await f.get()), removed);
  });

  await t.test('all methods require active Advisor/Coordinator membership, not assignment to this student', async () => {
    const body = await f.body();
    const before = await f.snapshot();
    for (const [actor, status] of [[null, 401], [f.admin, 403], [f.student, 403], [f.normal, 403], [f.removed, 403], [f.inactive, 401]]) {
      for (const method of ['GET', 'POST', 'PATCH', 'DELETE']) {
        expect(await f.call(method, `${f.path()}${method === 'GET' ? `?termId=${f.term._id}` : ''}`,
          method === 'GET' ? undefined : method === 'PATCH' ? { ...body, currentSlotId: body.slotId } : body, actor), status);
      }
    }
    assert.deepEqual(await f.snapshot(), before);
    expect(await f.write('POST', f.lecture, {}, f.student, f.coordinator));
  });

  await t.test('strict Joi rejects unknown/prototype fields, malformed IDs and unsafe or coerced versions', async () => {
    const body = await f.body();
    const before = await f.snapshot();
    for (const version of [null, '0', -1, 0.5, Number.MAX_SAFE_INTEGER, false]) expect(await f.call('POST', f.path(), { ...body, version }), 400);
    for (const key of ['termId', 'slotId', 'definitionToken', 'version']) {
      const missing = { ...body };
      delete missing[key];
      expect(await f.call('POST', f.path(), missing), 400);
    }
    for (const key of ['studentId', 'assignedCount', 'status', 'selectedCourseIds', 'courseIds', 'price', '__proto__', 'constructor']) {
      expect(await f.call('POST', f.path(), JSON.parse(`{${JSON.stringify(body).slice(1, -1)},"${key}":{}}`)), 400);
    }
    for (const key of ['termId', 'slotId']) expect(await f.call('POST', f.path(), { ...body, [key]: 'g'.repeat(24) }), 400);
    expect(await f.call('PATCH', f.path(), body), 400);
    expect(await f.call('DELETE', f.path(), { ...body, currentSlotId: body.slotId }), 400);
    expect(await f.call('GET', `${f.path()}?termId=${f.term._id}&unknown=true`), 400);
    expect(await f.call('GET', `/api/slot-assignments/students/not-public/courses/${f.course._id}?termId=${f.term._id}`), 400);
    expect(await f.get(f.course, f.normal), 404);
    assert.deepEqual(await f.snapshot(), before);
  });

  await t.test('eligible unselected preview works without a draft or GPA and never selects or reserves', async () => {
    await StudentSchedule.deleteMany({});
    await Student.updateOne({ _id: f.student._id }, { $set: { gpa: null } });
    const before = await f.snapshot();
    const view = expect(await f.get());
    assert.equal(view.course.selected, false);
    assert.equal(view.groups.length, 4);
    assert.ok(view.groups.every(({ canAssign }) => !canAssign));
    const body = { termId: String(f.term._id), version: 0, slotId: String(f.lecture._id), definitionToken: view.groups[0].definitionToken };
    expect(await f.call('POST', f.path(), body), 409);
    assert.deepEqual(await f.snapshot(), before);
    await Slot.deleteMany({});
    assert.deepEqual(expect(await f.get()).groups, []);
  });

  await t.test('closed, invalid deadlines and non-Draft schedules block every mutation without changes', async () => {
    await f.assignStored([f.lecture]);
    const body = await f.body();
    for (const status of ['Processed', 'Ready for Student Review', 'invalid']) {
      await StudentSchedule.collection.updateOne({ _id: f.schedule._id }, { $set: { status } });
      const before = await f.snapshot();
      for (const method of ['POST', 'PATCH', 'DELETE']) expect(await f.call(method, f.path(), method === 'PATCH' ? { ...body, currentSlotId: body.slotId } : body), 409);
      assert.deepEqual(await f.snapshot(), before);
    }
    await StudentSchedule.updateOne({ _id: f.schedule._id }, { $set: { status: 'Draft' } });
    for (const deadline of [null, 'invalid', new Date('2020-01-01')]) {
      await AcademicTerm.collection.updateOne({ _id: f.term._id }, { $set: { advisingDeadline: deadline } });
      const before = await f.snapshot();
      expect(await f.call('DELETE', f.path(), body), 409);
      assert.deepEqual(await f.snapshot(), before);
    }
  });

  await t.test('Cairo deadline day is inclusive, then closes at Cairo midnight', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-09T21:59:59Z') });
    await AcademicTerm.collection.updateOne({ _id: f.term._id }, { $set: { advisingDeadline: new Date('2026-11-09T00:00:00Z') } });
    expect(await f.write());
    t.mock.timers.setTime(Date.parse('2026-11-09T22:00:00Z'));
    const before = await f.snapshot();
    expect(await f.write('DELETE'), 409);
    assert.deepEqual(await f.snapshot(), before);
  });

  await t.test('same-type assignments, wrong current groups and different-course slots fail closed', async () => {
    await f.assignStored([f.lecture]);
    const before = await f.snapshot();
    expect(await f.write('POST', f.second), 409);
    expect(await f.write('PATCH', f.second, { currentSlotId: String(f.tutorial._id) }), 409);
    expect(await f.write('PATCH', f.lecture, { currentSlotId: String(f.lecture._id) }), 409);
    const body = await f.body(f.second, f.student, { slotId: String(new mongoose.Types.ObjectId()) });
    expect(await f.call('POST', f.path(), body), 409);
    assert.deepEqual(await f.snapshot(), before);
  });

  await t.test('child groups need their same-offering lecture and dependent children block lecture change/removal', async () => {
    expect(await f.write('POST', f.tutorial), 409);
    expect(await f.write());
    expect(await f.write('POST', f.tutorial));
    expect(await f.write('POST', f.lab));
    const before = await f.snapshot();
    expect(await f.write('PATCH', f.second, { currentSlotId: String(f.lecture._id) }), 409);
    expect(await f.write('DELETE', f.lecture), 409);
    assert.deepEqual(await f.snapshot(), before);
    expect(await f.write('DELETE', f.tutorial));
    expect(await f.write('DELETE', f.lab));
    expect(await f.write('PATCH', f.second, { currentSlotId: String(f.lecture._id) }));
  });

  await t.test('an orphan Tutorial permits matching Lecture repair but refuses incompatible acquisition without writes', async () => {
    await f.assignStored([f.tutorial]);
    const view = expect(await f.get());
    const matching = view.groups.find(({ id }) => id === String(f.lecture._id));
    const incompatible = view.groups.find(({ id }) => id === String(f.second._id));
    assert.equal(matching.currentSlotId, null);
    assert.equal(matching.canAssign, true);
    assert.equal(incompatible.currentSlotId, null);
    assert.equal(incompatible.canAssign, false);
    assert.match(incompatible.blockingReasons.join(' '), /incompatible Tutorial and Lab/);
    assert.equal(view.groups.find(({ id }) => id === String(f.tutorial._id)).canRemove, true);
    const before = await f.snapshot();
    assert.match(expect(await f.write('POST', f.second), 409).message, /incompatible Tutorial and Lab/);
    assert.deepEqual(await f.snapshot(), before);
    const repaired = expect(await f.write('POST', f.lecture));
    assert.equal(await f.count(), 1);
    assert.equal(await f.count(f.tutorial), 1);
    assert.equal(repaired.groups.find(({ id }) => id === String(f.second._id)).canChange, false);
    const afterRepair = await f.snapshot();
    expect(await f.write('PATCH', f.second, { currentSlotId: String(f.lecture._id) }), 409);
    assert.deepEqual(await f.snapshot(), afterRepair);
    expect(await f.write('DELETE', f.tutorial));
    expect(await f.write('PATCH', f.second, { currentSlotId: String(f.lecture._id) }));
  });

  await t.test('zero assigned Lecture counters block Lab acquisition while valid Tutorial cleanup remains available', async () => {
    await f.assignStored([f.lecture, f.tutorial]);
    assert.equal(expect(await f.get()).groups.find(({ id }) => id === String(f.lab._id)).canAssign, true);
    await Slot.collection.updateOne({ _id: f.lecture._id }, { $set: { assignedCount: 0 } });
    const view = expect(await f.get());
    assert.equal(view.groups.find(({ id }) => id === String(f.lab._id)).canAssign, false);
    assert.ok(view.groups.every(({ canAssign, canChange }) => !canAssign && !canChange));
    assert.match(view.blockingReasons.join(' '), /assigned group has invalid capacity counters/);
    assert.equal(view.groups.find(({ id }) => id === String(f.tutorial._id)).canRemove, true);
    const before = await f.snapshot();
    assert.match(expect(await f.write('POST', f.lab), 409).message, /assigned group has invalid capacity counters/);
    assert.deepEqual(await f.snapshot(), before);
    expect(await f.write('DELETE', f.tutorial));
    assert.equal(await f.count(f.tutorial), 0);
    assert.equal(await f.count(), 0);
    assert.deepEqual((await f.saved()).slotIds.map(String), [String(f.lecture._id)]);
    assert.equal(expect(await f.get()).groups.find(({ id }) => id === String(f.lab._id)).canAssign, false);
    await Slot.collection.updateOne({ _id: f.lecture._id }, { $set: { assignedCount: 1 } });
    expect(await f.write('POST', f.lab));
    assert.equal(await f.count(f.lab), 1);
  });

  await t.test('lab-only courses work without a lecture', async () => {
    await Course.updateOne({ _id: f.course._id }, { $set: { lectureHours: 0, tutorialHours: 0 } });
    await Slot.updateOne({ _id: f.lab._id }, { $set: { lectureGroup: null } });
    const view = expect(await f.write('POST', f.lab));
    assert.deepEqual(view.course.requiredTypes, ['Lab']);
    assert.equal(await f.count(f.lab), 1);
  });

  await t.test('fresh catalogue component hours reject missing, extra and fractional session counts after publication', async () => {
    for (const [field, slot] of [['lectureHours', f.lecture], ['tutorialHours', f.tutorial], ['labHours', f.lab]]) {
      if (field === 'tutorialHours') await f.assignStored([f.lecture]);
      const body = await f.body(slot);
      for (const hours of [4, 1, 3]) {
        await Course.updateOne({ _id: f.course._id }, { $set: { [field]: hours } });
        const before = await f.snapshot();
        const view = expect(await f.get());
        const group = view.groups.find(({ id }) => id === String(slot._id));
        assert.equal(group.definitionToken, body.definitionToken, 'catalogue changes do not change the slot-only token');
        assert.equal(group.canAssign, false);
        expect(await f.call('POST', f.path(), body), 409);
        assert.deepEqual(await f.snapshot(), before);
      }
      await Course.updateOne({ _id: f.course._id }, { $set: { [field]: 2 } });
      const original = await Slot.collection.findOne({ _id: slot._id });
      await Slot.updateOne({ _id: slot._id }, { $push: { sessions: { day: 'Thursday', startTime: '14:00', endTime: '16:00', room: 'Extra' } } });
      const before = await f.snapshot();
      expect(await f.write('POST', slot), 409);
      assert.deepEqual(await f.snapshot(), before);
      await Slot.collection.replaceOne({ _id: slot._id }, original);
    }
    const body = await f.body(f.second, f.student, { currentSlotId: String(f.lecture._id) });
    await Course.updateOne({ _id: f.course._id }, { $set: { lectureHours: 4 } });
    const before = await f.snapshot();
    expect(await f.call('PATCH', f.path(), body), 409);
    assert.deepEqual(await f.snapshot(), before);
    expect(await f.write('DELETE', f.lecture));
  });

  await t.test('null-parent children cannot be assigned or bypass conservative lecture cleanup protection', async () => {
    await Slot.updateMany({ _id: { $in: [f.tutorial._id, f.lab._id] } }, { $set: { lectureGroup: null } });
    await f.assignStored([f.lecture]);
    for (const child of [f.tutorial, f.lab]) {
      const before = await f.snapshot();
      const row = expect(await f.get()).groups.find(({ id }) => id === String(child._id));
      assert.equal(row.lectureGroup, null);
      assert.equal(row.canAssign, false);
      assert.match(row.blockingReasons.join(' '), /needs a Lecture parent/);
      expect(await f.write('POST', child), 409);
      assert.deepEqual(await f.snapshot(), before);
    }
    await StudentSchedule.updateOne({ _id: f.schedule._id }, { $push: { slotIds: f.tutorial._id } });
    await Slot.updateOne({ _id: f.tutorial._id }, { $inc: { assignedCount: 1 } });
    const before = await f.snapshot();
    expect(await f.write('PATCH', f.second, { currentSlotId: String(f.lecture._id) }), 409);
    expect(await f.write('DELETE', f.lecture), 409);
    assert.deepEqual(await f.snapshot(), before);
    expect(await f.write('DELETE', f.tutorial));
    expect(await f.write('DELETE', f.lecture));
    await Course.updateOne({ _id: f.course._id }, { $set: { lectureHours: 0 } });
    expect(await f.write('POST', f.tutorial));
  });

  await t.test('raw object sessions are diagnostic data, not a GET or cleanup 500', async () => {
    const course = await f.makeCourse();
    const broken = await f.makeSlot({ sessions: [{ day: 'Wednesday', startTime: '08:00', endTime: '10:00', room: 'Other' }] }, await f.offer(course));
    await f.assignStored([f.lecture, broken]);
    await Slot.collection.updateOne({ _id: broken._id }, { $set: { sessions: { broken: true } } });
    const view = expect(await f.get());
    assert.equal(view.groups[0].canRemove, true);
    assert.equal(view.groups[1].canChange, false);
    const before = await f.snapshot();
    expect(await f.write('PATCH', f.second, { currentSlotId: String(f.lecture._id) }), 409);
    assert.deepEqual(await f.snapshot(), before);
    expect(await f.write('DELETE', f.lecture));
    assert.equal(await f.count(), 0);
    assert.equal(await f.count(broken), 1);
    const otherView = expect(await f.get(course));
    const group = otherView.groups[0];
    assert.deepEqual(group.sessions, []);
    assert.equal(group.canRemove, true);
    expect(await f.call('DELETE', f.path(course), {
      termId: String(f.term._id), version: otherView.workspace.draft.version,
      slotId: group.id, definitionToken: group.definitionToken,
    }));
    assert.equal(await f.count(broken), 0);
    assert.deepEqual((await f.saved()).slotIds, []);
  });

  await t.test('full and clashing groups stay visible; every session participates and a whole group takes one seat', async () => {
    const course = await f.makeCourse();
    const other = await f.makeSlot({ sessions: [{ day: 'Tuesday', startTime: '09:00', endTime: '11:00', room: 'Other' }] }, await f.offer(course));
    await f.assignStored([other]);
    await Course.updateOne({ _id: f.course._id }, { $set: { lectureHours: 4 } });
    await Slot.updateOne({ _id: f.lecture._id }, { $set: { sessions: [
      { day: 'Sunday', startTime: '08:00', endTime: '10:00', room: 'B1' },
      { day: 'Tuesday', startTime: '10:00', endTime: '12:00', room: 'B1' },
    ] } });
    await Slot.updateOne({ _id: f.second._id }, { $set: { assignedCount: 2 } });
    let view = expect(await f.get());
    assert.equal(view.groups.length, 4);
    assert.match(view.groups[0].blockingReasons.join(' '), /overlap/);
    assert.equal(view.groups[1].remainingCapacity, 0);
    expect(await f.write(), 409);
    expect(await f.write('POST', f.second), 409);
    await Slot.updateOne({ _id: other._id }, { $set: { sessions: [{ day: 'Wednesday', startTime: '09:00', endTime: '11:00', room: 'Other' }] } });
    view = expect(await f.write());
    assert.equal(await f.count(), 1);
    assert.equal(view.groups[0].sessions.length, 2);
    await Slot.updateOne({ _id: f.lecture._id }, { $set: { assignedCount: 2 } });
    view = expect(await f.get());
    assert.equal(view.groups[0].remainingCapacity, 0, 'own seat is not added to global remaining capacity');
    assert.equal(view.groups[0].canRemove, true);
  });

  await t.test('assignments at exactly the allowance work; over-budget/project/academic changes do not activate extras', async () => {
    await Course.updateOne({ _id: f.course._id }, { $set: { creditHours: 24 } });
    assert.equal(expect(await f.get()).workspace.draft.canAdd, false);
    expect(await f.write());
    expect(await f.write('DELETE'));
    for (const change of [
      { Model: Course, id: f.course._id, fields: { creditHours: 25 } },
      { Model: StudentSchedule, id: f.schedule._id, fields: { bachelorProject: { selectedBy: f.advisor._id, selectedAt: new Date() } } },
    ]) {
      await change.Model.updateOne({ _id: change.id }, { $set: change.fields });
      const before = await f.snapshot();
      expect(await f.write(), 409);
      assert.deepEqual(await f.snapshot(), before);
    }
  });

  await t.test('published exact cohort, progression, prerequisites and latest mandatory eligibility are revalidated after preview', async () => {
    const body = await f.body();
    const cases = [
      [CourseOffering, f.offering, { isPublished: false }],
      [CourseOffering, f.offering, { eligibleGroups: [{ major: 'CS', semester: 7 }] }],
      [Course, f.course, { studyPlan: [{ major: 'CS', semester: 9 }] }],
      [Course, f.course, { prerequisites: [new mongoose.Types.ObjectId()] }],
      [Course, f.course, { offeringSeasons: ['Spring'] }],
      [Student, f.student, { gpa: null }],
    ];
    for (const [Model, doc, fields] of cases) {
      const original = await Model.collection.findOne({ _id: doc._id });
      await Model.collection.updateOne({ _id: doc._id }, { $set: fields });
      const before = await f.snapshot();
      expect(await f.call('POST', f.path(), body), 409);
      assert.deepEqual(await f.snapshot(), before);
      await Model.collection.replaceOne({ _id: doc._id }, original);
    }
    await f.record();
    assert.equal(expect(await f.get()).groups[0].canAssign, true, 'selected failed courses remain mandatory repeat candidates');
    const anotherMandatory = await f.makeCourse();
    await f.record(anotherMandatory, 'unattended');
    expect(await f.call('POST', f.path(), body), 409);
    await StudentSchedule.updateOne({ _id: f.schedule._id }, { $push: { selectedCourseIds: anotherMandatory._id } });
    expect(await f.call('POST', f.path(), body));
  });

  await t.test('removal is independent of GPA, budget, publication, eligibility and mandatory status', async () => {
    await f.assignStored([f.lecture]);
    await f.record();
    await Student.updateOne({ _id: f.student._id }, { $set: { gpa: null, major: null } });
    await Course.updateOne({ _id: f.course._id }, { $set: { creditHours: 100, prerequisites: [new mongoose.Types.ObjectId()] } });
    await CourseOffering.updateOne({ _id: f.offering._id }, { $set: { isPublished: false } });
    const view = expect(await f.get());
    assert.equal(view.groups[0].canRemove, true);
    expect(await f.write('DELETE'));
    assert.equal(await f.count(), 0);
    assert.equal(expect(await f.get()).course.selected, true);
  });

  await t.test('last-slot cleanup adds only the legacy selection marker and respects raw Group3 courseIds', async () => {
    await f.assignStored([f.lecture]);
    await StudentSchedule.collection.updateOne({ _id: f.schedule._id }, { $unset: { selectedCourseIds: '' } });
    const removed = expect(await f.write('DELETE'));
    assert.equal(removed.course.selected, true);
    assert.deepEqual((await f.saved()).selectedCourseIds.map(String), [String(f.course._id)]);
    await f.assignStored([f.lecture]);
    await StudentSchedule.collection.updateOne({ _id: f.schedule._id }, { $unset: { selectedCourseIds: '' }, $set: { courseIds: [f.course._id] } });
    expect(await f.write('DELETE'));
    const saved = await f.saved();
    assert.equal(Object.hasOwn(saved, 'selectedCourseIds'), false);
    assert.deepEqual(saved.courseIds.map(String), [String(f.course._id)]);
    const view = expect(await f.get());
    assert.equal(view.course.selected, true);
    assert.equal(view.workspace.selectedCourses[0].id, String(f.course._id));
    assert.equal(view.workspace.draft.selectedCreditHours, 3);
    expect(await f.write());
  });

  await t.test('Req 72 refuses upstream selections before writes, while slot assignment and cleanup stay available', async () => {
    const ownedCourse = await f.makeCourse();
    const original = await f.saved();
    for (const slotted of [false, true]) {
      for (const explicitlySelected of [undefined, false, true]) {
        const schedule = {
          ...original, courseIds: [f.course._id],
          selectedCourseIds: [ownedCourse._id, ...(explicitlySelected ? [f.course._id] : [])],
        };
        if (explicitlySelected === undefined) delete schedule.selectedCourseIds;
        await StudentSchedule.collection.replaceOne({ _id: f.schedule._id }, schedule);
        if (slotted) await f.assignStored([f.lecture]);
        const view = expect(await f.get());
        const row = view.workspace.selectedCourses.find(({ id }) => id === String(f.course._id));
        assert.equal(row.canRemove, false);
        assert.match(row.blockingReasons.join(' '), /Course removal for upstream draft selections is not integrated/);
        assert.equal(view.workspace.draft.canRemove, true);
        if (explicitlySelected !== undefined) {
          assert.equal(view.workspace.selectedCourses.find(({ id }) => id === String(ownedCourse._id)).canRemove, true);
        }
        const before = await f.snapshot();
        const response = await f.call('DELETE', `/api/schedules/students/${f.student.studentId}/courses`, {
          termId: String(f.term._id), courseId: String(f.course._id), version: view.workspace.draft.version,
        });
        assert.match(expect(response, 409).message, /upstream draft selections/);
        assert.deepEqual(await f.snapshot(), before);
        const assignedSlot = slotted ? f.second : f.lecture;
        if (slotted) expect(await f.write('PATCH', f.second, { currentSlotId: String(f.lecture._id) }));
        else expect(await f.write());
        const removed = expect(await f.write('DELETE', assignedSlot));
        assert.equal(removed.course.selected, true);
        assert.equal(removed.workspace.selectedCourses.find(({ id }) => id === String(f.course._id)).canRemove, false);
        assert.deepEqual((await f.saved()).courseIds.map(String), [String(f.course._id)]);
        if (explicitlySelected === undefined) assert.equal(Object.hasOwn(await f.saved(), 'selectedCourseIds'), false);
        assert.equal(await f.count(), 0);
        assert.equal(await f.count(f.second), 0);
      }
    }
  });

  await t.test('malformed selections, unresolved ownership, duplicates and invalid counters fail without corruption', async () => {
    const original = await f.saved();
    for (const fields of [
      { selectedCourseIds: [f.course._id, null] }, { courseIds: 'bad' }, { slotIds: [null] },
      { slotIds: [new mongoose.Types.ObjectId()] }, { slotIds: [f.lecture._id, f.lecture._id] },
    ]) {
      await StudentSchedule.collection.replaceOne({ _id: original._id }, { ...original, ...fields });
      const before = await f.snapshot();
      expect(await f.write(), 409);
      assert.deepEqual(await f.snapshot(), before);
    }
    await StudentSchedule.collection.replaceOne({ _id: original._id }, original);
    await f.assignStored([f.lecture]);
    for (const fields of [{ assignedCount: 0 }, { assignedCount: -1 }, { assignedCount: '1' }, { assignedCount: 3 }, { assignedCount: 1, maxCapacity: 0 }]) {
      await Slot.collection.updateOne({ _id: f.lecture._id }, { $set: fields });
      const before = await f.snapshot();
      expect(await f.write('DELETE'), 409);
      assert.deepEqual(await f.snapshot(), before);
    }
  });

  await t.test('definition tokens reject capacity/time/parent edits but ignore changing seat counts', async () => {
    const body = await f.body();
    const original = await Slot.collection.findOne({ _id: f.lecture._id });
    for (const fields of [{ maxCapacity: 3 }, { groupNumber: 3 }, { sessions: [{ day: 'Thursday', startTime: '10:00', endTime: '12:00', room: 'New' }] }]) {
      await Slot.collection.updateOne({ _id: f.lecture._id }, { $set: fields });
      const before = await f.snapshot();
      assert.match(expect(await f.call('POST', f.path(), body), 409).message, /definition changed/i);
      assert.deepEqual(await f.snapshot(), before);
      await Slot.collection.replaceOne({ _id: original._id }, original);
    }
    await Slot.updateOne({ _id: f.lecture._id }, { $inc: { assignedCount: 1 } });
    expect(await f.call('POST', f.path(), body));
    assert.equal(await f.count(), 2);
  });

  await t.test('same-version writes and double-click removal have one winner and no double decrement', async () => {
    let body = await f.body();
    let results = await Promise.all([f.call('POST', f.path(), body), f.call('POST', f.path(), body, f.coordinator)]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
    assert.equal(await f.count(), 1);
    assert.equal((await f.saved()).__v, 1);
    body = await f.body();
    results = await Promise.all([f.call('DELETE', f.path(), body), f.call('DELETE', f.path(), body, f.coordinator)]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
    assert.equal(await f.count(), 0);
    assert.equal((await f.saved()).__v, 2);
  });

  await t.test('two students compete for the final seat without any process-local mutex', async () => {
    await f.makeSchedule(f.other);
    await Slot.updateOne({ _id: f.lecture._id }, { $set: { maxCapacity: 1 } });
    const bodies = await Promise.all([f.body(), f.body(f.lecture, f.other)]);
    const results = await Promise.all([
      f.call('POST', f.path(), bodies[0]), f.call('POST', f.path(f.course, f.other), bodies[1], f.coordinator),
    ]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
    assert.equal(await f.count(), 1);
    assert.equal(await StudentSchedule.countDocuments({ slotIds: f.lecture._id }), 1);
  });

  await t.test('competing replacements claim before release and the losing student keeps their old group', async () => {
    await f.makeSchedule(f.other);
    await f.assignStored([f.lecture]);
    await f.assignStored([f.lecture], f.other);
    await Slot.updateOne({ _id: f.second._id }, { $set: { maxCapacity: 1 } });
    const bodies = await Promise.all([f.student, f.other].map((student) =>
      f.body(f.second, student, { currentSlotId: String(f.lecture._id) })));
    const results = await Promise.all([
      f.call('PATCH', f.path(), bodies[0]), f.call('PATCH', f.path(f.course, f.other), bodies[1], f.coordinator),
    ]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
    assert.equal(await f.count(), 1);
    assert.equal(await f.count(f.second), 1);
    assert.equal(await StudentSchedule.countDocuments({ slotIds: f.lecture._id, __v: 0 }), 1);
    assert.equal(await StudentSchedule.countDocuments({ slotIds: f.second._id, __v: 1 }), 1);
  });

  await t.test('a failed schedule CAS rolls back the claimed new seat, released old seat and metadata pins', async (t) => {
    await f.assignStored([f.lecture]);
    const body = await f.body(f.second, f.student, { currentSlotId: String(f.lecture._id) });
    const before = await f.snapshot();
    const update = StudentSchedule.collection.updateOne;
    t.mock.method(StudentSchedule.collection, 'updateOne', async function (...args) {
      if (args[1]?.$set?.slotIds) {
        assert.ok(args[2]?.session);
        assert.equal(await f.count(), 1, 'outside readers still see the old seat until commit');
        return { matchedCount: 0 };
      }
      return update.apply(this, args);
    });
    expect(await f.call('PATCH', f.path(), body), 409);
    assert.deepEqual(await f.snapshot(), before);
  });

  await t.test('release failure aborts a replacement including its new claim', async (t) => {
    await f.assignStored([f.lecture]);
    const body = await f.body(f.second, f.student, { currentSlotId: String(f.lecture._id) });
    const before = await f.snapshot();
    const update = Slot.collection.updateOne;
    t.mock.method(Slot.collection, 'updateOne', function (...args) {
      return args[1]?.$inc?.assignedCount === -1 ? { matchedCount: 0 } : update.apply(this, args);
    });
    expect(await f.call('PATCH', f.path(), body), 409);
    assert.deepEqual(await f.snapshot(), before);
  });

  await t.test('external metadata edits after the snapshot force retry and fresh eligibility or token rejection', async (t) => {
    const body = await f.body();
    const update = AcademicTerm.collection.updateOne;
    let entered = 0;
    t.mock.method(AcademicTerm.collection, 'updateOne', async function (...args) {
      if (args[2]?.session && entered++ === 0) {
        await CourseOffering.collection.updateOne({ _id: f.offering._id }, { $set: { isPublished: false } });
      }
      return update.apply(this, args);
    });
    expect(await f.call('POST', f.path(), body), 409);
    assert.equal(await f.count(), 0);
    assert.equal((await f.saved()).__v, 0);
    assert.equal((await AcademicTerm.findById(f.term._id).lean()).__v, 0, 'aborted pins are rolled back');
  });

  await t.test('pins revalidate cross-process deadline, GPA, catalogue, records, target and retained-slot edits', async (t) => {
    const retainedCourse = await f.makeCourse({ creditHours: 0 });
    const retained = await f.makeSlot({ sessions: [{ day: 'Wednesday', startTime: '08:00', endTime: '10:00', room: 'Retained' }] }, await f.offer(retainedCourse));
    await f.assignStored([retained]);
    const record = await f.record(f.course, 'current');
    const body = await f.body();
    for (const [Model, doc, fields] of [
      [AcademicTerm, f.term, { advisingDeadline: new Date('2020-01-01') }],
      [Student, f.student, { gpa: null }],
      [Course, f.course, { creditHours: 100 }],
      [Course, f.course, { lectureHours: 4 }],
      [AcademicRecord, record, { result: 'passed' }],
      [Slot, f.lecture, { maxCapacity: 3 }],
      [Slot, retained, { sessions: [{ day: 'Sunday', startTime: '09:00', endTime: '11:00', room: 'Other' }] }],
    ]) {
      const original = await Model.collection.findOne({ _id: doc._id });
      const update = AcademicTerm.collection.updateOne;
      let injections = 0;
      const mock = t.mock.method(AcademicTerm.collection, 'updateOne', async function (...args) {
        if (args[2]?.session && injections++ === 0) {
          if (Model === AcademicTerm) await update.call(this, { _id: doc._id }, { $set: fields });
          else await Model.collection.updateOne({ _id: doc._id }, { $set: fields });
        }
        return update.apply(this, args);
      });
      try {
        expect(await f.call('POST', f.path(), body), 409);
        assert.equal(await f.count(), 0);
        assert.equal(await f.count(retained), 1);
        assert.equal((await f.saved()).__v, 0);
      } finally {
        mock.mock.restore();
        await Model.collection.replaceOne({ _id: doc._id }, original);
      }
    }
  });

  await t.test('a late primary/majority record-set check catches passed-record insertions after all transactional reads', async (t) => {
    for (const method of ['POST', 'PATCH']) {
      await AcademicRecord.deleteMany({});
      if (method === 'PATCH') await f.assignStored([f.lecture]);
      const body = await f.body(method === 'POST' ? f.lecture : f.second, f.student,
        method === 'PATCH' ? { currentSlotId: String(f.lecture._id) } : {});
      const find = AcademicRecord.collection.find;
      let checks = 0, inserted, afterInsertion;
      const mock = t.mock.method(AcademicRecord.collection, 'find', function (filter, options, ...args) {
        const cursor = find.call(this, filter, options, ...args);
        if (options?.session === null && options?.readConcern?.level === 'majority') {
          assert.equal(options.readPreference, 'primary');
          assert.deepEqual(options.projection, { _id: 1, studentId: 1, courseId: 1, result: 1, academicYear: 1, season: 1 });
          const toArray = cursor.toArray.bind(cursor);
          cursor.toArray = async () => {
            checks++;
            inserted = await f.record(f.course, 'passed');
            afterInsertion = await f.snapshot();
            return toArray();
          };
        }
        return cursor;
      });
      const claim = t.mock.method(Slot, 'findOneAndUpdate', () => assert.fail('a record-set conflict must happen before claiming any seat'));
      try {
        assert.match(expect(await f.call(method, f.path(), body), 409).message, /Academic records changed/);
        assert.equal(checks, 1);
        assert.equal(claim.mock.callCount(), 0);
        assert.equal(await AcademicRecord.countDocuments({ _id: inserted._id }), 1);
        assert.deepEqual(await f.snapshot(), afterInsertion, 'only the independent insertion survives the rollback');
      } finally {
        mock.mock.restore();
        claim.mock.restore();
      }
    }
  });

  await t.test('the late record comparison includes membership and relevant fields but ignores metadata-only pins', async (t) => {
    await f.record(f.course, 'current');
    const body = await f.body();
    const before = await f.snapshot();
    const find = AcademicRecord.collection.find;
    for (const change of ['deleted', 'courseId', 'studentId', 'result', 'academicYear', 'season']) {
      const mock = t.mock.method(AcademicRecord.collection, 'find', function (filter, options, ...args) {
        const cursor = find.call(this, filter, options, ...args);
        if (options?.session === null && options?.readConcern?.level === 'majority') {
          const toArray = cursor.toArray.bind(cursor);
          cursor.toArray = async () => {
            const records = await toArray();
            if (change === 'deleted') return [];
            records[0][change] = change.endsWith('Id') ? new mongoose.Types.ObjectId() : 'changed';
            return records;
          };
        }
        return cursor;
      });
      try {
        assert.match(expect(await f.call('POST', f.path(), body), 409).message, /Academic records changed/);
        assert.deepEqual(await f.snapshot(), before);
      } finally { mock.mock.restore(); }
    }
    expect(await f.call('POST', f.path(), body));
  });

  await t.test('an advisor removed after authentication cannot commit using a stale membership snapshot', async (t) => {
    const body = await f.body();
    const update = Advisor.collection.updateOne;
    let injections = 0;
    t.mock.method(Advisor.collection, 'updateOne', async function (...args) {
      if (args[2]?.session && String(args[0]._id) === String(f.advisor._id) && injections++ === 0) {
        await update.call(this, { _id: f.advisor._id }, { $set: { inAdvisingSystem: false } });
      }
      return update.apply(this, args);
    });
    try {
      expect(await f.call('POST', f.path(), body), 403);
      assert.equal(await f.count(), 0);
      assert.equal((await f.saved()).__v, 0);
    } finally {
      await update.call(Advisor.collection, { _id: f.advisor._id }, { $set: { inAdvisingSystem: true } });
    }
  });

  await t.test('MongoDB code 20 is a graceful 503 and aborts every preceding transactional write', async (t) => {
    await f.assignStored([f.lecture]);
    const body = await f.body(f.second, f.student, { currentSlotId: String(f.lecture._id) });
    const before = await f.snapshot();
    t.mock.method(StudentSchedule.collection, 'updateOne', () => {
      throw Object.assign(new Error('Transaction numbers are only allowed on a replica set member or mongos'), { code: 20 });
    });
    expect(await f.call('PATCH', f.path(), body), 503);
    assert.deepEqual(await f.snapshot(), before);
  });
});

test('standalone slot previews remain readable and writes refuse before starting transactions', { timeout: 60000 }, async (t) => {
  const f = await fixture(t, false);
  await t.test('GET exposes the support gap and all writes are unchanged 503s', async (t) => {
    const view = expect(await f.get());
    assert.equal(view.transactionsSupported, false);
    assert.equal(view.groups[0].canAssign, false);
    const body = await f.body();
    const before = await f.snapshot();
    const transaction = t.mock.method(StudentSchedule.db, 'transaction', () => assert.fail('standalone must be detected before transaction start'));
    for (const method of ['POST', 'PATCH', 'DELETE']) expect(await f.call(method, f.path(), method === 'PATCH' ? { ...body, currentSlotId: body.slotId } : body), 503);
    assert.equal(transaction.mock.callCount(), 0);
    assert.deepEqual(await f.snapshot(), before);
  });
});
