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

// Req 24: duplicate course offerings from a previous term into a target term
test('Req 24 duplicate course offerings API on isolated standalone MongoDB', async (t) => {
  process.env.JWT_SECRET = 'duplicate-offering-test-only-signing-key';
  const mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('isolated_duplicate_offering_test'));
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
  const admin = await Admin.create({ fullName: 'Duplicate Admin', email: 'duplicate-admin@guc.edu.eg', passwordHash: 'test-only' });
  const advisor = await Advisor.create({ fullName: 'Duplicate Advisor', email: 'duplicate-advisor@guc.edu.eg', passwordHash: 'test-only' });
  const makeTerm = (season, academicYear, termStart, termEnd) => AcademicTerm.create({
    season, academicYear, termStart, termEnd, teachingStart: termStart, teachingEnd: termEnd,
    advisingDeadline: termStart, swapDeadline: termStart, createdBy: admin._id,
  });
  const source = await makeTerm('Winter', '2025/2026', '2025-10-01', '2026-01-31');
  const target = await makeTerm('Winter', '2026/2027', '2026-10-01', '2027-01-31');
  await makeTerm('Spring', '2026/2027', '2027-02-01', '2027-06-30');
  const summer = await makeTerm('Summer', '2026/2027', '2027-07-01', '2027-08-31');

  let instructor;
  let sequence = 500;
  let roomSequence = 0;
  t.beforeEach(async () => {
    await Promise.all([Course, CourseOffering, Instructor, Slot, StudentSchedule, ScheduleTemplate].map((Model) => Model.deleteMany({})));
    instructor = await Instructor.create({ fullName: 'Dr. Amr', email: 'amr@guc.edu.eg' });
  });

  const request = async (method, path, value, actor = admin) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/course-offerings${path}`, {
      method, headers: {
        ...(actor ? { Cookie: `token=${jwt.sign({ id: String(actor._id), tokenVersion: 0 }, process.env.JWT_SECRET)}` } : {}),
        ...(value === undefined ? {} : { 'Content-Type': 'application/json' }),
      }, ...(value === undefined ? {} : { body: JSON.stringify(value) }),
    });
    return { status: response.status, body: await response.json() };
  };
  const expect = (result, status) => assert.equal(result.status, status, JSON.stringify(result.body));
  const duplicate = (body = {}, actor = admin) => request('POST', '/duplicate', {
    sourceAcademicYear: '2025/2026', sourceSeason: 'Winter', termId: String(target._id), ...body,
  }, actor);

  const makeCourse = (extra = {}) => Course.create({
    code: `CSEN ${++sequence}`, name: 'Duplicate Test Course', creditHours: 6, type: 'core',
    lectureHours: 2, tutorialHours: 2, labHours: 2, studyPlan: [{ major: 'CS', semester: 3 }],
    offeringSeasons: ['Winter'], createdBy: admin._id, ...extra,
  });
  const session = (extra = {}) => ({ day: 'Sunday', startTime: '08:00', endTime: '09:00', room: `Room ${++roomSequence}`, ...extra });
  const fullGroups = () => [
    { type: 'Lecture', groupNumber: 1, lectureGroup: null, sessions: [session()], maxCapacity: 120 },
    { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, sessions: [session({ day: 'Monday' })], maxCapacity: 25 },
    { type: 'Lab', groupNumber: 1, lectureGroup: 1, sessions: [session({ day: 'Tuesday' })], maxCapacity: 20 },
  ];
  const offer = async ({ term = source, course, instructors = [instructor], slots = fullGroups(), isPublished = false } = {}) => {
    course ??= await makeCourse();
    const offering = await CourseOffering.create({
      courseId: course._id, termId: term._id, instructorIds: instructors.map((record) => record._id),
      eligibleGroups: [{ major: 'CS', semester: 3 }, { major: 'DMET', semester: 5 }], isPublished, createdBy: admin._id,
    });
    const saved = await Slot.insertMany(slots.map((slot) => ({ ...slot, offeringId: offering._id })));
    return { offering, course, slots: saved };
  };
  const targetCopyOf = (course, term = target) => CourseOffering.findOne({ courseId: course._id, termId: term._id }).lean();

  await t.test('only logged-in administrators can duplicate offerings', async () => {
    expect(await duplicate({}, null), 401);
    expect(await duplicate({}, advisor), 403);
  });

  await t.test('copies offerings, instructors, groups and slots as unpublished drafts with fresh capacity', async () => {
    const { offering, course, slots } = await offer({ isPublished: true });
    await Slot.updateMany({ offeringId: offering._id }, { $set: { assignedCount: 12 } });
    await StudentSchedule.create({ studentId: new mongoose.Types.ObjectId(), termId: source._id, slotIds: [slots[0]._id] });

    const result = await duplicate();
    expect(result, 201);
    assert.equal(result.body.created.length, 1);
    assert.equal(result.body.created[0].code, course.code);
    assert.deepEqual(result.body.skipped, []);

    const copy = await targetCopyOf(course);
    assert.equal(copy.isPublished, false);
    assert.equal(String(copy.createdBy), String(admin._id));
    assert.deepEqual(copy.instructorIds.map(String), [String(instructor._id)]);
    assert.deepEqual(copy.eligibleGroups, [{ major: 'CS', semester: 3 }, { major: 'DMET', semester: 5 }]);

    const copiedSlots = await Slot.find({ offeringId: copy._id }).sort({ type: 1 }).lean();
    const sourceSlots = await Slot.find({ offeringId: offering._id }).sort({ type: 1 }).lean();
    assert.equal(copiedSlots.length, 3);
    copiedSlots.forEach((slot, index) => {
      const original = sourceSlots[index];
      assert.deepEqual(
        { type: slot.type, groupNumber: slot.groupNumber, lectureGroup: slot.lectureGroup, sessions: slot.sessions, maxCapacity: slot.maxCapacity },
        { type: original.type, groupNumber: original.groupNumber, lectureGroup: original.lectureGroup, sessions: original.sessions, maxCapacity: original.maxCapacity },
      );
      assert.equal(slot.assignedCount, 0);
      assert.notEqual(String(slot._id), String(original._id));
    });

    const detail = await request('GET', `/${copy._id}`);
    expect(detail, 200);
    assert.ok(detail.body.slots.every((slot) => slot.remainingCapacity === slot.maxCapacity));

    // Nothing student-related is copied, and the source term is untouched.
    assert.equal(await StudentSchedule.countDocuments({ termId: target._id }), 0);
    assert.ok(sourceSlots.every((slot) => slot.assignedCount === 12));
    assert.equal((await CourseOffering.findById(offering._id).lean()).isPublished, true);
  });

  await t.test('skips a course already offered in the target term and never overwrites it', async () => {
    const { course } = await offer();
    const other = await Instructor.create({ fullName: 'Dr. Mona', email: 'mona@guc.edu.eg' });
    const { offering: existing } = await offer({ term: target, course, instructors: [other], slots: [] });

    const result = await duplicate();
    expect(result, 200);
    assert.deepEqual(result.body.created, []);
    assert.deepEqual(result.body.skipped, [{ code: course.code, reason: 'Already offered in Winter 2026/2027' }]);
    const stillThere = await CourseOffering.findById(existing._id).lean();
    assert.deepEqual(stillThere.instructorIds.map(String), [String(other._id)]);
    assert.equal(await Slot.countDocuments({ offeringId: existing._id }), 0);
  });

  await t.test('skips a course that is not offered in the target season', async () => {
    const { course: winterOnly } = await offer();
    const { course: withSummer } = await offer({ course: await makeCourse({ offeringSeasons: ['Winter', 'Summer'] }) });

    const result = await duplicate({ termId: String(summer._id) });
    expect(result, 201);
    assert.deepEqual(result.body.created.map((entry) => entry.code), [withSummer.code]);
    assert.deepEqual(result.body.skipped, [{ code: winterOnly.code, reason: 'Not offered in Summer' }]);
    assert.equal(await targetCopyOf(winterOnly, summer), null);
  });

  await t.test('flags room conflicts but still creates the draft, which cannot be published until fixed', async () => {
    const shared = { day: 'Wednesday', startTime: '10:00', endTime: '11:30', room: 'H12' };
    const [lecture, tutorial, lab] = fullGroups();
    await offer({ term: target, slots: [{ ...lecture, sessions: [shared] }] });
    const { course } = await offer({ slots: [{ ...lecture, sessions: [{ ...shared, startTime: '11:00', endTime: '12:30' }] }, tutorial, lab] });

    const result = await duplicate();
    expect(result, 201);
    const rooms = result.body.conflicts.filter((conflict) => conflict.type === 'Room');
    assert.equal(rooms.length, 1);
    assert.equal(rooms[0].code, course.code);
    assert.match(rooms[0].message, /room H12/);

    const copy = await targetCopyOf(course);
    assert.equal(copy.isPublished, false);
    const published = await request('PATCH', '/publish', { termId: String(target._id), publish: true, offeringIds: [String(copy._id)] });
    expect(published, 409);
  });

  await t.test('flags an instructor whose copied lecture overlaps another lecture in the target term', async () => {
    const [lecture] = fullGroups();
    const { course: existingCourse } = await offer({ term: target, slots: [{ ...lecture, sessions: [session({ day: 'Thursday', startTime: '08:00', endTime: '09:30' })] }] });
    const { course } = await offer({ slots: [{ ...lecture, sessions: [session({ day: 'Thursday', startTime: '09:00', endTime: '10:30' })] }] });

    const result = await duplicate();
    expect(result, 201);
    const instructors = result.body.conflicts.filter((conflict) => conflict.type === 'Instructor');
    assert.equal(instructors.length, 1);
    assert.equal(instructors[0].code, course.code);
    assert.match(instructors[0].message, new RegExp(`Dr\\. Amr teaches ${course.code} Lecture group 1 .* and ${existingCourse.code} Lecture group 1`));
    assert.deepEqual(result.body.conflicts.filter((conflict) => conflict.type === 'Room'), []);
  });

  await t.test('flags instructor conflicts between two copies only once', async () => {
    const [lecture] = fullGroups();
    await offer({ slots: [{ ...lecture, sessions: [session({ day: 'Saturday' })] }] });
    await offer({ slots: [{ ...lecture, sessions: [session({ day: 'Saturday' })] }] });

    const result = await duplicate();
    expect(result, 201);
    assert.equal(result.body.created.length, 2);
    assert.equal(result.body.conflicts.filter((conflict) => conflict.type === 'Instructor').length, 1);
  });

  await t.test('rejects a missing, empty, same or later source term and invalid input', async () => {
    expect(await duplicate({ sourceAcademicYear: '2020/2021' }), 404);
    expect(await duplicate(), 404);
    await offer();
    expect(await duplicate({ termId: String(source._id) }), 400);
    const later = await duplicate({ sourceAcademicYear: '2026/2027', sourceSeason: 'Spring' });
    expect(later, 400);
    assert.match(later.body.message, /before the target term/);
    expect(await duplicate({ sourceSeason: 'Autumn' }), 400);
    expect(await duplicate({ termId: 'not-an-id' }), 400);
    expect(await duplicate({ termId: String(new mongoose.Types.ObjectId()) }), 404);
    expect(await duplicate({ assignedCount: 5 }), 400);
    assert.equal(await CourseOffering.countDocuments({ termId: target._id }), 0);
  });

  await t.test('two simultaneous requests copy each course only once', async () => {
    await offer();
    await offer();

    const results = await Promise.all([duplicate(), duplicate()]);
    results.forEach((result) => assert.ok([200, 201].includes(result.status), JSON.stringify(result.body)));
    assert.deepEqual(results.map((result) => result.body.created.length).sort(), [0, 2]);
    assert.equal(await CourseOffering.countDocuments({ termId: target._id }), 2);
    assert.equal(await Slot.countDocuments({ offeringId: { $in: (await CourseOffering.find({ termId: target._id })).map((offering) => offering._id) } }), 6);
  });
});
