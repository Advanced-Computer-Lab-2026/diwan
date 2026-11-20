import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import offeringRoutes from '../routes/course-offering-routes.js';
import User from '../models/user.js';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import Slot from '../models/slot.js';
import StudentSchedule from '../models/student-schedule.js';
import ScheduleTemplate from '../models/schedule-template.js';

test('Sprint 1 offering API on isolated standalone MongoDB', async (t) => {
  process.env.JWT_SECRET = 'offering-test-only-signing-key';
  const mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('isolated_offering_test'));
  const app = express();
  app.use(express.json({ strict: false }), cookieParser());
  app.use('/api/course-offerings', offeringRoutes);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await mongoose.disconnect();
    await mongo.stop();
  });
  await Promise.all([User, AcademicTerm, Course, CourseOffering, Instructor, Slot, StudentSchedule, ScheduleTemplate].map((Model) => Model.init()));
  const admin = await Admin.create({ fullName: 'Offering Admin', email: 'offering-admin@guc.edu.eg', passwordHash: 'test-only' });
  const advisor = await Advisor.create({ fullName: 'Offering Advisor', email: 'offering-advisor@guc.edu.eg', passwordHash: 'test-only' });
  const makeTerm = (season) => AcademicTerm.create({
    season, academicYear: '2026/2027', createdBy: admin._id,
    termStart: '2026-10-01', termEnd: '2027-01-31', teachingStart: '2026-10-02', teachingEnd: '2027-01-30',
    advisingDeadline: '2026-10-15', swapDeadline: '2026-10-15',
  });
  const winter = await makeTerm('Winter');
  const spring = await makeTerm('Spring');
  let instructor;
  let sequence = 300;
  let roomSequence = 0;
  t.beforeEach(async () => {
    await Promise.all([Course, CourseOffering, Instructor, Slot, StudentSchedule, ScheduleTemplate].map((Model) => Model.deleteMany({})));
    instructor = await Instructor.create({ fullName: 'Instructor', email: 'instructor@guc.edu.eg' });
  });
  const request = async (method, path = '', value, actor = admin) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/course-offerings${path}`, {
      method, headers: {
        ...(actor ? { Cookie: `token=${jwt.sign({ id: String(actor._id), tokenVersion: 0 }, process.env.JWT_SECRET)}` } : {}),
        ...(value === undefined ? {} : { 'Content-Type': 'application/json' }),
      }, ...(value === undefined ? {} : { body: JSON.stringify(value) }),
    });
    return { status: response.status, body: await response.json() };
  };
  const expect = (result, status) => assert.equal(result.status, status, JSON.stringify(result.body));
  const makeCourse = (extra = {}) => Course.create({
    code: `CSEN ${++sequence}`, name: 'Offering Test Course', creditHours: 6, type: 'core',
    lectureHours: 2, tutorialHours: 2, labHours: 2, studyPlan: [{ major: 'CS', semester: 3 }],
    offeringSeasons: ['Winter'], createdBy: admin._id, ...extra,
  });
  const metadata = (course, term = winter) => ({
    courseId: String(course._id), termId: String(term._id), instructorIds: [String(instructor._id)],
    eligibleGroups: [{ major: 'CS', semester: 3 }],
  });
  const session = (extra = {}) => ({ day: 'Sunday', startTime: '08:00', endTime: '09:00', room: `Room ${++roomSequence}`, ...extra });
  const group = (type, extra = {}) => ({
    type, groupNumber: 1, lectureGroup: type === 'Lecture' ? null : 1,
    sessions: [session({ day: { Lecture: 'Sunday', Tutorial: 'Monday', Lab: 'Tuesday' }[type] })],
    maxCapacity: 30, ...extra,
  });
  const create = async (course = null, slots = [], term = winter) => {
    course ??= await makeCourse();
    const result = await request('POST', '', { ...metadata(course, term), slots });
    expect(result, 201);
    return result.body;
  };
  const publish = (ids, value = true, term = winter) => request('PATCH', '/publish', {
    termId: String(term._id), publish: value, ...(ids === undefined ? {} : { offeringIds: ids }),
  });
  const schedule = (slotIds) => StudentSchedule.create({ studentId: new mongoose.Types.ObjectId(), termId: winter._id, slotIds });
  const template = (slotIds) => ScheduleTemplate.create({
    termId: winter._id, major: 'CS', semester: 3, lectureGroup: 1, tutorialGroup: 1, slotIds, createdBy: admin._id,
  });

  await t.test('admin-only access', async () => {
    expect(await request('GET', '/options', undefined, null), 401);
    expect(await request('GET', '/options', undefined, advisor), 403);
    expect(await request('POST', '', {}, advisor), 403);
  });

  await t.test('metadata-only creation is an unpublished draft with additive readiness', async () => {
    const course = await makeCourse();
    const result = await request('POST', '', metadata(course));
    expect(result, 201);
    assert.equal(result.body.isPublished, false);
    assert.deepEqual(result.body.slots, []);
    assert.equal(result.body.publicationReadiness.ready, false);
    assert.ok(result.body.publicationReadiness.blockers.some((message) => /Lecture/.test(message)));
    assert.deepEqual(result.body.expectedSessionCounts, { Lecture: 1, Tutorial: 1, Lab: 1 });
    const stored = await CourseOffering.findById(result.body._id).lean();
    assert.equal(stored.publicationReadiness, undefined);
    assert.equal(stored.expectedSessionCounts, undefined);
    assert.equal(String(stored.createdBy), String(admin._id));
    expect(await request('POST', '', metadata(course)), 409);
  });

  await t.test('options, list and detail retain existing projections and add curriculum fields', async () => {
    const offering = await create();
    const options = await request('GET', '/options');
    expect(options, 200);
    const course = options.body.courses[0];
    for (const field of ['code', 'name', 'creditHours', 'offeringSeasons', 'lectureHours', 'tutorialHours', 'labHours', 'studyPlan']) {
      assert.notEqual(course[field], undefined, field);
      assert.deepEqual(offering.courseId[field], course[field]);
    }
    assert.deepEqual(course.expectedSessionCounts, offering.expectedSessionCounts);
    const list = await request('GET', `?termId=${winter._id}&isPublished=false`);
    expect(list, 200);
    assert.equal(list.body[0].publicationReadiness.ready, false);
    const detail = await request('GET', `/${offering._id}`);
    expect(detail, 200);
    assert.deepEqual(detail.body, list.body[0]);
  });

  await t.test('each type has groups, not one row per meeting; count follows hours without duration assumptions', async () => {
    const course = await makeCourse({ lectureHours: 4, tutorialHours: 4, labHours: 4 });
    const slots = ['Lecture', 'Tutorial', 'Lab'].flatMap((type) => [1, 2].map((groupNumber) => group(type, {
      groupNumber, lectureGroup: type === 'Lecture' ? null : groupNumber,
      sessions: [session({ day: 'Sunday' }), session({ day: 'Wednesday' })],
    })));
    const offering = await create(course, slots);
    assert.equal(offering.slots.length, 6);
    assert.ok(offering.slots.every((slot) => slot.sessions.length === 2 && slot.assignedCount === 0 && slot.remainingCapacity === 30));
    assert.equal(offering.publicationReadiness.ready, true, JSON.stringify(offering.publicationReadiness));
    expect(await publish([offering._id]), 200);
  });

  await t.test('partial draft groups are allowed, but all required components and meeting counts gate publication', async () => {
    const course = await makeCourse({ lectureHours: 4 });
    const offering = await create(course, [group('Lecture')]);
    const blocked = await publish([offering._id]);
    expect(blocked, 409);
    assert.ok(blocked.body.errors.some((message) => /needs 2 sessions/.test(message)));
    assert.ok(blocked.body.errors.some((message) => /Tutorial/.test(message)));
    expect(await request('PATCH', `/${offering._id}/slots/${offering.slots[0]._id}`, {
      sessions: [session(), session({ day: 'Wednesday' })],
    }), 200);
    expect(await request('POST', `/${offering._id}/slots`, group('Tutorial')), 201);
    const complete = await request('POST', `/${offering._id}/slots`, group('Lab'));
    expect(complete, 201);
    assert.equal(complete.body.publicationReadiness.ready, true);
    expect(await publish([offering._id]), 200);
  });

  await t.test('malformed metadata/scalars/arrays and duplicate integers/references produce structured 400s', async () => {
    const course = await makeCourse();
    const base = metadata(course);
    const badBodies = [null, [], 'bad', 7,
      { ...base, instructorIds: null }, { ...base, instructorIds: base.instructorIds[0] },
      { ...base, instructorIds: [null] }, { ...base, instructorIds: [42] }, { ...base, instructorIds: [null, 42] },
      { ...base, instructorIds: [...base.instructorIds, ...base.instructorIds] },
      { ...base, eligibleGroups: null }, { ...base, eligibleGroups: {} }, { ...base, eligibleGroups: [null] },
      { ...base, eligibleGroups: [null, null] }, { ...base, eligibleGroups: [null, ...base.eligibleGroups] },
      { ...base, eligibleGroups: [] }, { ...base, eligibleGroups: [{ major: 'CS', semester: 3.5 }] },
      { ...base, eligibleGroups: [{ major: 'CS', semester: '3' }] }, { ...base, eligibleGroups: [...base.eligibleGroups, ...base.eligibleGroups] },
      { ...base, eligibleGroups: [{ major: 'MET', semester: 3 }] }, { ...base, slots: null }, { ...base, slots: {} },
      { ...base, slots: [null] }, { ...base, isPublished: true }, { ...base, createdBy: String(admin._id) },
    ];
    for (const body of badBodies) {
      const result = await request('POST', '', body);
      expect(result, 400);
      assert.ok(Array.isArray(result.body.errors));
      assert.ok(result.body.details.every((detail) => typeof detail.path === 'string'));
    }
    assert.equal(await CourseOffering.countDocuments(), 0);
  });

  await t.test('malformed groups, sessions, capacities and write-protected counters are rejected without 500s', async () => {
    const offering = await create();
    const badGroups = [null, [], 'bad',
      group('Lecture', { sessions: null }), group('Lecture', { sessions: {} }), group('Lecture', { sessions: [null] }),
      group('Lecture', { sessions: [] }), group('Lecture', { sessions: [session({ day: null })] }),
      group('Lecture', { sessions: [session({ room: 42 })] }), group('Lecture', { sessions: [session({ room: ' ' })] }),
      group('Lecture', { sessions: [session({ startTime: 'bad' })] }), group('Lecture', { sessions: [session({ endTime: '07:00' })] }),
      group('Lecture', { sessions: [session({ room: 'A' }), session({ room: 'B' })] }),
      group('Lecture', { groupNumber: 1.2 }), group('Lecture', { groupNumber: '1' }),
      group('Lecture', { groupNumber: Number.MAX_SAFE_INTEGER + 1 }), group('Lecture', { maxCapacity: 1.5 }),
      group('Lecture', { maxCapacity: null }), group('Lecture', { maxCapacity: '30' }),
      group('Lecture', { assignedCount: 4 }), group('Lecture', { remainingCapacity: 10 }),
      group('Lecture', { lectureGroup: 1 }), group('Tutorial', { lectureGroup: 1.5 }),
    ];
    for (const body of badGroups) {
      const result = await request('POST', `/${offering._id}/slots`, body);
      expect(result, 400);
      assert.ok(result.body.errors.length);
      assert.ok(result.body.details.length);
    }
    assert.equal(await Slot.countDocuments(), 0);
    for (const sessions of [null, [null]]) {
      await assert.rejects(new Slot({ ...group('Lecture'), offeringId: offering._id, sessions }).validate(), mongoose.Error.ValidationError);
    }
    await assert.rejects(new CourseOffering({ ...metadata(await Course.findById(offering.courseId._id)), instructorIds: null,
      createdBy: admin._id }).validate(), mongoose.Error.ValidationError);
  });

  await t.test('invalid path/query IDs, missing references and malformed updates are handled explicitly', async () => {
    expect(await request('GET', '/not-an-id'), 400);
    expect(await request('GET', '?termId[]=bad'), 400);
    expect(await request('GET', '?termId=abcdefghijkl'), 400);
    expect(await request('GET', `?termId=${winter._id}&isPublished[]=true`), 400);
    const course = await makeCourse();
    expect(await request('POST', '', { ...metadata(course), courseId: String(new mongoose.Types.ObjectId()) }), 404);
    expect(await request('POST', '', { ...metadata(course), termId: String(new mongoose.Types.ObjectId()) }), 404);
    expect(await request('POST', '', { ...metadata(course), instructorIds: [String(new mongoose.Types.ObjectId())] }), 404);
    const offering = await create(course, [group('Lecture')]);
    for (const body of [null, {}, { instructorIds: null }, { instructorIds: [null] }, { eligibleGroups: [null] }, { isPublished: true }, { courseId: String(course._id) }]) {
      expect(await request('PATCH', `/${offering._id}`, body), 400);
    }
    for (const body of [null, {}, { sessions: null }, { sessions: [null] }, { groupNumber: 1.1 }, { assignedCount: 1 }]) {
      expect(await request('PATCH', `/${offering._id}/slots/${offering.slots[0]._id}`, body), 400);
    }
    expect(await request('DELETE', `/${offering._id}/slots/not-an-id`), 400);
  });

  await t.test('lecture rename and type change cannot strand children, and invalid lecture references are rejected', async () => {
    const offering = await create(null, [group('Lecture'), group('Tutorial'), group('Lab')]);
    const lecture = offering.slots.find((slot) => slot.type === 'Lecture');
    expect(await request('PATCH', `/${offering._id}/slots/${lecture._id}`, { groupNumber: 2 }), 400);
    expect(await request('PATCH', `/${offering._id}/slots/${lecture._id}`, { type: 'Lab' }), 400);
    expect(await request('DELETE', `/${offering._id}/slots/${lecture._id}`), 409);
    expect(await request('POST', `/${offering._id}/slots`, group('Tutorial', { groupNumber: 2, lectureGroup: 99 })), 400);
    expect(await request('POST', `/${offering._id}/slots`, group('Tutorial', { groupNumber: 2, lectureGroup: null })), 400);
    assert.equal((await Slot.findById(lecture._id)).type, 'Lecture');
    const standalone = await create(await makeCourse({ tutorialHours: 0, labHours: 0 }), [group('Lecture')]);
    expect(await request('PATCH', `/${standalone._id}/slots/${standalone.slots[0]._id}`, { groupNumber: 2 }), 200);
  });

  await t.test('room clashes are term-scoped and normalized; adjacent meetings are allowed', async () => {
    const course = await makeCourse({ tutorialHours: 0, labHours: 0 });
    const offering = await create(course, [group('Lecture', { sessions: [session({ room: 'B1' })] })]);
    const clash = await request('POST', '', { ...metadata(await makeCourse()), slots: [group('Lecture', { sessions: [session({ room: ' b1 ' })] })] });
    expect(clash, 409);
    expect(await request('POST', `/${offering._id}/slots`, group('Lecture', { groupNumber: 2,
      sessions: [session({ room: 'b1', startTime: '09:00', endTime: '10:00' })] })), 201);
    await create(await makeCourse(), [group('Lecture', { sessions: [session({ room: 'B1' })] })], spring);
  });

  await t.test('student schedules and templates block proposed overlaps even in different rooms, excluding self', async () => {
    const first = await create(await makeCourse({ tutorialHours: 0, labHours: 0 }), [group('Lecture')]);
    const second = await create(await makeCourse({ tutorialHours: 0, labHours: 0 }), [group('Lecture', {
      sessions: [session({ startTime: '10:00', endTime: '11:00' })],
    })]);
    const slot = first.slots[0];
    const patch = { sessions: [session({ startTime: '10:30', endTime: '11:30' })] };
    await schedule([slot._id, second.slots[0]._id]);
    const studentClash = await request('PATCH', `/${first._id}/slots/${slot._id}`, patch);
    expect(studentClash, 409);
    assert.match(studentClash.body.errors[0], /Student schedule/);
    await StudentSchedule.deleteMany({});
    await template([slot._id, second.slots[0]._id]);
    const templateClash = await request('PATCH', `/${first._id}/slots/${slot._id}`, patch);
    expect(templateClash, 409);
    assert.match(templateClash.body.errors[0], /Schedule template/);
    expect(await request('PATCH', `/${first._id}/slots/${slot._id}`, { sessions: [session()] }), 200);
    assert.equal((await Slot.findById(slot._id)).sessions[0].startTime, '08:00');
  });

  await t.test('capacity below assigned students and assigned slot/offering deletion are blocked', async () => {
    const offering = await create(null, [group('Lecture')]);
    const slot = offering.slots[0];
    await Slot.updateOne({ _id: slot._id }, { $inc: { assignedCount: 5 } });
    expect(await request('PATCH', `/${offering._id}/slots/${slot._id}`, { maxCapacity: 4 }), 409);
    const equal = await request('PATCH', `/${offering._id}/slots/${slot._id}`, { maxCapacity: 5 });
    expect(equal, 200);
    assert.equal(equal.body.slots[0].remainingCapacity, 0);
    expect(await request('DELETE', `/${offering._id}/slots/${slot._id}`), 409);
    expect(await request('DELETE', `/${offering._id}`), 409);
    assert.ok(await CourseOffering.exists({ _id: offering._id }));
    assert.ok(await Slot.exists({ _id: slot._id }));
  });

  await t.test('schedule/template references block deletion and unpublishing independently of counters', async () => {
    const offering = await create(await makeCourse({ tutorialHours: 0, labHours: 0 }), [group('Lecture')]);
    expect(await publish([offering._id]), 200);
    for (const makeRecord of [schedule, template]) {
      const record = await makeRecord([offering.slots[0]._id]);
      expect(await request('DELETE', `/${offering._id}/slots/${offering.slots[0]._id}`), 409);
      expect(await request('DELETE', `/${offering._id}`), 409);
      expect(await publish([offering._id], false), 409);
      await record.deleteOne();
    }
    await Slot.updateOne({ _id: offering.slots[0]._id }, { $inc: { assignedCount: 1 } });
    expect(await publish([offering._id], false), 409);
    await Slot.updateOne({ _id: offering.slots[0]._id }, { $inc: { assignedCount: -1 } });
    expect(await publish([offering._id], false), 200);
    expect(await request('DELETE', `/${offering._id}`), 200);
    assert.equal(await Slot.countDocuments(), 0);
  });

  await t.test('published offerings cannot lose a required component, meeting, or last group', async () => {
    const offering = await create(null, [group('Lecture'), group('Tutorial'), group('Lab')]);
    expect(await publish([offering._id]), 200);
    const lab = offering.slots.find((slot) => slot.type === 'Lab');
    expect(await request('DELETE', `/${offering._id}/slots/${lab._id}`), 409);
    expect(await request('PATCH', `/${offering._id}/slots/${lab._id}`, { type: 'Tutorial', groupNumber: 2 }), 409);
    assert.equal((await CourseOffering.findById(offering._id)).isPublished, true);
    const extra = await request('POST', `/${offering._id}/slots`, group('Lab', { groupNumber: 2 }));
    expect(extra, 201);
    expect(await request('DELETE', `/${offering._id}/slots/${lab._id}`), 200);
    const lectureOnly = await create(await makeCourse({ tutorialHours: 0, labHours: 0 }), [group('Lecture')]);
    expect(await publish([lectureOnly._id]), 200);
    expect(await request('DELETE', `/${lectureOnly._id}/slots/${lectureOnly.slots[0]._id}`), 409);
    expect(await publish([lectureOnly._id], false), 200);
    expect(await request('DELETE', `/${lectureOnly._id}/slots/${lectureOnly.slots[0]._id}`), 200);
    const twice = await create(await makeCourse({ lectureHours: 4, tutorialHours: 0, labHours: 0 }), [group('Lecture', {
      sessions: [session(), session({ day: 'Wednesday' })],
    })]);
    expect(await publish([twice._id]), 200);
    expect(await request('PATCH', `/${twice._id}/slots/${twice.slots[0]._id}`, { sessions: [session()] }), 409);
    assert.equal((await Slot.findById(twice.slots[0]._id)).sessions.length, 2);
  });

  await t.test('an assigned published offering invalidated by legacy catalogue changes can be repaired group by group', async () => {
    const course = await makeCourse({ creditHours: 2, tutorialHours: 0, labHours: 0 });
    const offering = await create(course, [group('Lecture'), group('Lecture', { groupNumber: 2 })]);
    expect(await publish([offering._id]), 200);
    await Slot.updateMany({ offeringId: offering._id }, { $inc: { assignedCount: 2 } });
    // Deliberately create the historical inconsistency only in this disposable database.
    await Course.updateOne({ _id: course._id }, { $set: { lectureHours: 4, creditHours: 4 } });
    expect(await publish([offering._id], false), 409);
    const original = await request('GET', `/${offering._id}`);
    assert.equal(original.body.publicationReadiness.blockers.length, 2);

    const other = await create(await makeCourse({ creditHours: 2, tutorialHours: 0, labHours: 0 }), [group('Lecture', {
      sessions: [session({ day: 'Wednesday', startTime: '10:00', endTime: '11:00' })],
    })]);
    await schedule([offering.slots[0]._id, other.slots[0]._id]);
    const conflict = await request('PATCH', `/${offering._id}/slots/${offering.slots[0]._id}`, {
      sessions: [...offering.slots[0].sessions, session({ day: 'Wednesday', startTime: '10:30', endTime: '11:30' })],
    });
    expect(conflict, 409);
    assert.ok(conflict.body.errors.some((message) => /Student schedule/.test(message)));
    expect(await request('PATCH', `/${offering._id}/slots/${offering.slots[0]._id}`, { maxCapacity: 1 }), 409);

    const first = await request('PATCH', `/${offering._id}/slots/${offering.slots[0]._id}`, {
      sessions: [...offering.slots[0].sessions, session({ day: 'Wednesday' })],
    });
    expect(first, 200);
    assert.equal(first.body.isPublished, true);
    assert.equal(first.body.publicationReadiness.ready, false);
    assert.equal(first.body.publicationReadiness.blockers.length, 1);
    assert.match(first.body.publicationReadiness.blockers[0], /Lecture group 2 needs 2 sessions/);
    assert.ok(first.body.slots.every((slot) => slot.assignedCount === 2));

    // A change that retains the same blocker is not a strict repair.
    expect(await request('PATCH', `/${offering._id}/slots/${offering.slots[1]._id}`, {
      sessions: [...offering.slots[1].sessions, session({ day: 'Wednesday' }), session({ day: 'Thursday' })],
    }), 409);
    assert.equal((await Slot.findById(offering.slots[1]._id)).sessions.length, 1);
    const second = await request('PATCH', `/${offering._id}/slots/${offering.slots[1]._id}`, {
      sessions: [...offering.slots[1].sessions, session({ day: 'Wednesday' })],
    });
    expect(second, 200);
    assert.equal(second.body.publicationReadiness.ready, true);
    assert.equal(second.body.isPublished, true);
    expect(await request('PATCH', `/${offering._id}/slots/${offering.slots[0]._id}`, { sessions: offering.slots[0].sessions }), 409);
  });

  await t.test('lab-only courses need no lecture and season mismatch remains a blocked draft', async () => {
    const course = await makeCourse({ lectureHours: 0, tutorialHours: 0, labHours: 4 });
    const offering = await create(course, [group('Lab', { lectureGroup: null,
      sessions: [session(), session({ day: 'Wednesday' })] })]);
    assert.equal(offering.publicationReadiness.ready, true);
    expect(await publish([offering._id]), 200);
    const wrongSeason = await create(await makeCourse({ tutorialHours: 0, labHours: 0 }), [group('Lecture')], spring);
    assert.equal(wrongSeason.isPublished, false);
    assert.ok(wrongSeason.publicationReadiness.blockers.some((message) => /Spring/.test(message)));
    expect(await publish([wrongSeason._id], true, spring), 409);
  });

  await t.test('publication also checks stale instructor references and unusable stored capacities/times', async () => {
    const offering = await create(await makeCourse({ tutorialHours: 0, labHours: 0 }), [group('Lecture')]);
    await Instructor.deleteOne({ _id: instructor._id });
    const missing = await publish([offering._id]);
    expect(missing, 409);
    assert.ok(missing.body.errors.some((message) => /instructors/.test(message)));
    await Instructor.collection.insertOne(instructor.toObject());
    await Slot.collection.updateOne({ _id: new mongoose.Types.ObjectId(offering.slots[0]._id) }, { $set: { assignedCount: 31 } });
    expect(await publish([offering._id]), 409);
    await Slot.collection.updateOne({ _id: new mongoose.Types.ObjectId(offering.slots[0]._id) }, {
      $set: { assignedCount: 0, 'sessions.0.endTime': '07:00' },
    });
    expect(await publish([offering._id]), 409);
  });

  await t.test('explicit bulk IDs never broaden; any blocker/missing target refuses the entire batch before writes', async (sub) => {
    const good = await create(await makeCourse({ tutorialHours: 0, labHours: 0 }), [group('Lecture')]);
    const blocked = await create();
    const outside = await create(await makeCourse({ tutorialHours: 0, labHours: 0 }), [group('Lecture')]);
    const write = sub.mock.method(CourseOffering, 'findOneAndUpdate', CourseOffering.findOneAndUpdate);
    const result = await publish([good._id, blocked._id]);
    expect(result, 409);
    assert.ok(result.body.details.some((detail) => detail.path === `offeringIds.${blocked._id}`));
    assert.equal(write.mock.callCount(), 0);
    assert.equal(await CourseOffering.countDocuments({ isPublished: true }), 0);
    expect(await publish([good._id, String(new mongoose.Types.ObjectId())]), 404);
    assert.equal(write.mock.callCount(), 0);
    const exact = await publish([good._id]);
    expect(exact, 200);
    assert.equal(exact.body.changed, 1);
    assert.equal((await CourseOffering.findById(outside._id)).isPublished, false);
    const idempotent = await publish([good._id]);
    expect(idempotent, 200);
    assert.equal(idempotent.body.changed, 0);
    assert.equal(idempotent.body.alreadyInState, 1);
    for (const ids of [[], null, [good._id, good._id], [good._id, good._id.toUpperCase()], [null]]) {
      expect(await publish(ids), 400);
    }
    expect(await request('PATCH', '/publish', { termId: String(winter._id), publish: 'true', offeringIds: [good._id] }), 400);
  });

  await t.test('the concrete all-term publication API remains supported when IDs are omitted', async () => {
    await create(await makeCourse({ tutorialHours: 0, labHours: 0 }), [group('Lecture')]);
    await create(await makeCourse({ tutorialHours: 0, labHours: 0 }), [group('Lecture')]);
    const result = await publish(undefined);
    expect(result, 200);
    assert.equal(result.body.changed, 2);
  });

  await t.test('same-process conflicting room mutations are serialized per term', async () => {
    const [first, second] = await Promise.all([makeCourse(), makeCourse()]);
    const slots = [group('Lecture', { sessions: [session({ room: 'Concurrent room' })] })];
    const results = await Promise.all([first, second].map((course) => request('POST', '', { ...metadata(course), slots })));
    assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
    assert.equal(await CourseOffering.countDocuments(), 1);
    assert.equal(await Slot.countDocuments(), 1);
  });

  await t.test('a seat taken between validation and capacity write refuses the update', async (sub) => {
    const offering = await create(null, [group('Lecture')]);
    const slotId = offering.slots[0]._id;
    const original = Slot.findOneAndUpdate;
    sub.mock.method(Slot, 'findOneAndUpdate', async function (...args) {
      await Slot.updateOne({ _id: slotId }, { $inc: { assignedCount: 5 } });
      return original.apply(this, args);
    });
    expect(await request('PATCH', `/${offering._id}/slots/${slotId}`, { maxCapacity: 4 }), 409);
    const stored = await Slot.findById(slotId);
    assert.equal(stored.assignedCount, 5);
    assert.equal(stored.maxCapacity, 30);
  });

  await t.test('offering deletion restores already-deleted groups if another group gains an assignment', async (sub) => {
    const offering = await create(null, [group('Lecture'), group('Lecture', { groupNumber: 2 })]);
    const stored = await Slot.find({ offeringId: offering._id }).sort({ _id: 1 }).lean();
    // Use the actual deletion order rather than relying on group/type sorting.
    const order = await Slot.find({ offeringId: offering._id }).lean();
    const original = Slot.deleteOne;
    let injected = false;
    sub.mock.method(Slot, 'deleteOne', async function (...args) {
      if (!injected) {
        injected = true;
        await Slot.updateOne({ _id: order[1]._id }, { $inc: { assignedCount: 1 } });
      }
      return original.apply(this, args);
    });
    expect(await request('DELETE', `/${offering._id}`), 409);
    assert.ok(await CourseOffering.exists({ _id: offering._id }));
    assert.equal(await Slot.countDocuments({ offeringId: offering._id }), stored.length);
    assert.equal((await Slot.findById(order[1]._id)).assignedCount, 1);
  });

  await t.test('late schedule references compensate a slot delete instead of leaving a dangling reference', async (sub) => {
    const offering = await create(null, [group('Lecture')]);
    const original = Slot.deleteOne;
    sub.mock.method(Slot, 'deleteOne', async function (...args) {
      const result = await original.apply(this, args);
      await schedule([offering.slots[0]._id]);
      return result;
    });
    expect(await request('DELETE', `/${offering._id}/slots/${offering.slots[0]._id}`), 409);
    assert.ok(await Slot.exists({ _id: offering.slots[0]._id }));
  });

  await t.test('late offering references restore the parent and deleted groups together', async (sub) => {
    const offering = await create(null, [group('Lecture')]);
    const original = CourseOffering.deleteOne;
    sub.mock.method(CourseOffering, 'deleteOne', async function (...args) {
      const result = await original.apply(this, args);
      await schedule([offering.slots[0]._id]);
      return result;
    });
    expect(await request('DELETE', `/${offering._id}`), 409);
    assert.ok(await CourseOffering.exists({ _id: offering._id }));
    assert.ok(await Slot.exists({ _id: offering.slots[0]._id }));
  });

  await t.test('a conditional bulk write failure compensates earlier writes without publishing other IDs', async (sub) => {
    const first = await create(await makeCourse({ tutorialHours: 0, labHours: 0 }), [group('Lecture')]);
    const second = await create(await makeCourse({ tutorialHours: 0, labHours: 0 }), [group('Lecture')]);
    const outside = await create(await makeCourse({ tutorialHours: 0, labHours: 0 }), [group('Lecture')]);
    const original = CourseOffering.findOneAndUpdate;
    let calls = 0;
    sub.mock.method(CourseOffering, 'findOneAndUpdate', function (...args) {
      if (++calls === 2) return Promise.resolve(null);
      return original.apply(this, args);
    });
    expect(await publish([first._id, second._id]), 409);
    assert.equal(await CourseOffering.countDocuments({ isPublished: true }), 0);
    assert.equal((await CourseOffering.findById(outside._id)).__v, 0);
  });

  await t.test('draft cleanup is not blocked by an unrelated stale instructor reference', async () => {
    const offering = await create(null, [group('Lecture')]);
    await Instructor.deleteOne({ _id: instructor._id });
    expect(await request('DELETE', `/${offering._id}/slots/${offering.slots[0]._id}`), 200);
    expect(await request('DELETE', `/${offering._id}`), 200);
  });

  await t.test('a late schedule clash compensates a slot edit without changing assigned counters', async (sub) => {
    const first = await create(await makeCourse({ tutorialHours: 0, labHours: 0 }), [group('Lecture')]);
    const second = await create(await makeCourse({ tutorialHours: 0, labHours: 0 }), [group('Lecture', {
      sessions: [session({ startTime: '10:00', endTime: '11:00' })],
    })]);
    const original = Slot.findOneAndUpdate;
    sub.mock.method(Slot, 'findOneAndUpdate', async function (...args) {
      const result = await original.apply(this, args);
      await schedule([first.slots[0]._id, second.slots[0]._id]);
      return result;
    });
    expect(await request('PATCH', `/${first._id}/slots/${first.slots[0]._id}`, {
      sessions: [session({ startTime: '10:30', endTime: '11:30' })],
    }), 409);
    const stored = await Slot.findById(first.slots[0]._id);
    assert.equal(stored.sessions[0].startTime, '08:00');
    assert.equal(stored.assignedCount, 0);
  });

  await t.test('late unpublish dependencies restore the complete selected batch', async (sub) => {
    const first = await create(await makeCourse({ tutorialHours: 0, labHours: 0 }), [group('Lecture')]);
    const second = await create(await makeCourse({ tutorialHours: 0, labHours: 0 }), [group('Lecture')]);
    expect(await publish([first._id, second._id]), 200);
    const original = CourseOffering.findOneAndUpdate;
    let injected = false;
    sub.mock.method(CourseOffering, 'findOneAndUpdate', async function (...args) {
      const result = await original.apply(this, args);
      if (!injected) {
        injected = true;
        await schedule([first.slots[0]._id]);
      }
      return result;
    });
    expect(await publish([first._id, second._id], false), 409);
    assert.equal(await CourseOffering.countDocuments({ isPublished: true }), 2);
  });
});
