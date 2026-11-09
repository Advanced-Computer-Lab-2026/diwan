import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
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

test('eligible course API on isolated MongoDB', async (t) => {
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
  await mongoose.connect(mongo.getUri('eligible_course_api_test'));
  const { default: app } = await import('../app.js');
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const passwordHash = await bcrypt.hash('eligible-course-test-password', 4);
  const staff = (fullName, email, extra = {}) => ({ fullName, email, passwordHash, ...extra });
  const admin = await Admin.create(staff('Admin', 'eligible-admin@guc.edu.eg'));
  const advisor = await Advisor.create(staff('Advisor', 'eligible-advisor@guc.edu.eg', { inAdvisingSystem: true }));
  const assignedAdvisor = await Advisor.create(staff('Assigned', 'eligible-assigned@guc.edu.eg', { inAdvisingSystem: true }));
  const outsideAdvisor = await Advisor.create(staff('Outside', 'eligible-outside@guc.edu.eg'));
  const inactiveAdvisor = await Advisor.create(staff('Inactive Advisor', 'eligible-inactive-advisor@guc.edu.eg', {
    inAdvisingSystem: true, isActive: false,
  }));
  const coordinator = await Coordinator.create(staff('Coordinator', 'eligible-coordinator@guc.edu.eg'));
  const inactiveCoordinator = await Coordinator.create(staff('Inactive Coordinator', 'eligible-inactive-coordinator@guc.edu.eg', {
    isActive: false,
  }));
  const studentData = (number, extra = {}) => ({
    fullName: `Eligible Student ${number}`, email: `eligible${number}@student.guc.edu.eg`, passwordHash,
    studentId: `64-${31000 + number}`, studentType: 'Advising', major: 'CS', currentSemester: 8,
    advisorId: assignedAdvisor._id, walletBalance: 500, ...extra,
  });
  const [student, normal, unassigned] = await Student.create([
    studentData(1), studentData(2, { studentType: 'Normal' }), studentData(3, { advisorId: null }),
  ]);
  const instructor = await Instructor.create({ fullName: 'Eligible Instructor', email: 'eligible-instructor@guc.edu.eg' });
  const courseData = (code, extra = {}) => ({
    code, name: `${code} course`, creditHours: 3, type: 'core',
    studyPlan: [{ major: 'CS', semester: 7 }, { major: 'DMET', semester: 7 }],
    offeringSeasons: ['Winter'], prerequisites: [], createdBy: admin._id, ...extra,
  });
  const makeCourse = (code, extra = {}) => Course.create(courseData(code, extra));
  let winter, spring, summer, closedWinter;
  const offer = (course, extra = {}) => CourseOffering.create({
    courseId: course._id, termId: winter._id, instructorIds: [instructor._id],
    eligibleGroups: [{ major: 'CS', semester: 8 }], isPublished: true, createdBy: admin._id, ...extra,
  });
  const attempt = (course, result, academicYear = '2025/2026', season = 'Winter', target = student) => AcademicRecord.create({
    studentId: target._id, courseId: course._id, result, academicYear, season,
    grade: result === 'passed' ? 'B' : result === 'failed' ? 'F' : null,
  });
  const makeSchedule = (extra = {}) => StudentSchedule.create({
    studentId: student._id, termId: winter._id, slotIds: [], selectedCourseIds: [], status: 'Draft', ...extra,
  });
  const project = () => ({ selectedBy: advisor._id, selectedAt: new Date('2026-01-01T12:00:00Z') });
  const makeSlot = (offering, extra = {}) => Slot.create({
    offeringId: offering._id, type: 'Lecture', groupNumber: 1,
    sessions: [{ day: 'Sunday', startTime: '08:00', endTime: '10:00', room: 'B1' }],
    maxCapacity: 30, assignedCount: 7, ...extra,
  });
  const request = async (path, actor = advisor, token) => {
    const response = await fetch(`${base}${path}`, {
      headers: actor || token ? {
        Cookie: `token=${token ?? jwt.sign({ id: String(actor._id), tokenVersion: 0 }, process.env.JWT_SECRET)}`,
      } : {},
    });
    return { status: response.status, body: await response.json() };
  };
  const path = (publicId = student.studentId) => `/api/eligible-courses/students/${encodeURIComponent(publicId)}`;
  const get = (actor = advisor, publicId = student.studentId, query = `termId=${winter._id}`) =>
    request(`${path(publicId)}?${query}`, actor);
  const expect = (result, status) => {
    assert.equal(result.status, status, JSON.stringify(result.body));
    return result.body;
  };
  const ids = (dto) => dto.courses.map(({ id }) => id).sort();
  const expectCourses = (dto, courses) => assert.deepEqual(ids(dto), courses.map(({ _id }) => String(_id)).sort());
  const snapshot = async () => {
    const collections = await mongoose.connection.db.listCollections().toArray();
    return Promise.all(collections.sort((left, right) => left.name.localeCompare(right.name))
      .map(async ({ name }) => [name, await mongoose.connection.db.collection(name).find().sort({ _id: 1 }).toArray()]));
  };

  t.beforeEach(async () => {
    await Promise.all([
      Course, AcademicRecord, AcademicTerm, CourseOffering, Slot, StudentSchedule,
      ScheduleTemplate, WalletTransaction, StudentWorkflowEvent,
    ].map((Model) => Model.deleteMany({})));
    await Student.collection.updateOne({ _id: student._id }, {
      $set: { major: 'CS', currentSemester: 8, walletBalance: 500, gpa: null, completedHours: 0 },
    });
    const termData = (season, academicYear, start, end) => ({
      season, academicYear, termStart: start, termEnd: end, teachingStart: start, teachingEnd: end,
      advisingDeadline: start, swapDeadline: end, createdBy: admin._id,
    });
    [winter, spring, summer, closedWinter] = await AcademicTerm.create([
      termData('Winter', '2035/2036', '2035-09-01', '2036-01-31'),
      termData('Spring', '2035/2036', '2036-02-01', '2036-06-30'),
      termData('Summer', '2035/2036', '2036-07-01', '2036-08-31'),
      termData('Winter', '2020/2021', '2020-09-01', '2021-01-31'),
    ]);
  });

  await t.test('requires authenticated active advising staff and rejects invalid sessions', async () => {
    for (const [actor, status] of [
      [null, 401], [admin, 403], [student, 403], [normal, 403], [outsideAdvisor, 403],
      [inactiveAdvisor, 401], [inactiveCoordinator, 401],
    ]) expect(await get(actor), status);
    for (const token of [
      'not-a-jwt',
      jwt.sign({ id: String(advisor._id), exp: 1 }, process.env.JWT_SECRET),
      jwt.sign({ id: String(new mongoose.Types.ObjectId()) }, process.env.JWT_SECRET),
      jwt.sign({ id: String(advisor._id), tokenVersion: 1 }, process.env.JWT_SECRET),
    ]) expect(await request(`${path()}?termId=${winter._id}`, null, token), 401);
    assert.equal(await StudentSchedule.countDocuments(), 0);
  });

  await t.test('advisors and coordinators may read any advising student without assignment restrictions', async () => {
    assert.notEqual(String(student.advisorId), String(advisor._id));
    for (const actor of [advisor, assignedAdvisor, coordinator]) {
      for (const target of [student, unassigned]) {
        const dto = expect(await get(actor, target.studentId), 200);
        assert.equal(dto.student.studentId, target.studentId);
      }
    }
  });

  await t.test('term list reads remain available to authenticated staff for the frontend', async () => {
    expect(await request('/api/terms', null), 401);
    for (const actor of [advisor, coordinator, admin]) {
      const dto = expect(await request('/api/terms', actor), 200);
      assert.equal(dto.total, 4);
      assert.deepEqual(dto.data.map(({ id }) => id), [summer, spring, winter, closedWinter].map(({ _id }) => String(_id)));
      assert.ok(dto.data.some(({ season }) => season === 'Summer'));
    }
    expect(await request('/api/terms', inactiveAdvisor), 401);
  });

  await t.test('validates public student IDs and distinguishes missing students and terms', async () => {
    for (const publicId of ['not-an-id', String(student._id), '64-31001-extra', '{"$ne":null}']) {
      expect(await get(advisor, publicId), 400);
    }
    for (const publicId of ['64-99999', normal.studentId]) expect(await get(advisor, publicId), 404);
    expect(await get(advisor, student.studentId, `termId=${new mongoose.Types.ObjectId()}`), 404);
    const dto = expect(await get(advisor, student.studentId, `termId=${String(winter._id).toUpperCase()}`), 200);
    assert.equal(dto.term.id, String(winter._id));
  });

  await t.test('strictly accepts only one required ObjectId query value, never arrays or injection keys', async () => {
    const valid = `termId=${winter._id}`;
    const before = await snapshot();
    for (const query of [
      '', 'termId=', 'termId=null', 'termId=false', 'termId=123', 'termId=abcdefghijkl', `termId=${'g'.repeat(24)}`,
      `termId=${winter._id}&termId=${winter._id}`, `termId[]=${winter._id}`, 'termId[$ne]=null',
      `termId=${encodeURIComponent('{"$ne":null}')}`, `${valid}&unknown=1`, `${valid}&major=CS`,
      `${valid}&studentId=${student.studentId}`, `${valid}&$where=true`, `${valid}&termId[$ne]=null`,
      `${valid}&__proto__[polluted]=true`, `${valid}&constructor[prototype][polluted]=true`,
    ]) expect(await get(advisor, student.studentId, query), 400);
    assert.deepEqual(await snapshot(), before);
  });

  await t.test('returns the exact safe flat DTO with prerequisite summaries and creates no draft', async () => {
    const prerequisite = await makeCourse('CSEN 101');
    const candidate = await makeCourse('CSEN 701', { prerequisites: [prerequisite._id], creditHours: 4 });
    const other = await makeCourse('CSEN 702', { type: 'elective' });
    const offering = await offer(candidate);
    const otherOffering = await offer(other);
    await attempt(prerequisite, 'passed');
    const before = await snapshot();
    const dto = expect(await get(), 200);
    const blockingReasons = [
      'An existing Draft schedule is required. Create the draft before adding courses.',
      'A finite GPA between 0.7 and 5 is required to determine the credit-hour allowance.',
    ];
    assert.deepEqual(dto, {
      student: { studentId: student.studentId, fullName: student.fullName, major: 'CS', currentSemester: 8 },
      term: { id: String(winter._id), season: 'Winter', academicYear: winter.academicYear },
      bachelorProjectSelected: false, unavailableReasons: [],
      selectedCourses: [], selectionIssues: [],
      draft: {
        id: null, lastSavedAt: null,
        status: null, version: null, canAdd: false, blockingReasons,
        selectedCreditHours: 0, allowedCreditHours: null, remainingCreditHours: null,
        extraCreditHoursRequired: null, activatedExtraCreditHours: null,
        extraHoursUnavailableReason: 'Extra-hours activation is not integrated.',
        canRemove: false,
        removalBlockingReasons: ['An existing Draft schedule is required. Create the draft before removing courses.'],
      },
      courses: [candidate, other].map((course, index) => ({
        id: String(course._id), offeringId: String((index === 0 ? offering : otherOffering)._id),
        code: course.code, name: course.name, creditHours: course.creditHours, type: course.type,
        plannedSemester: 7, offeringSeasons: ['Winter'], selected: false, requiresExtraHours: false,
        prerequisites: index === 0 ? [{ id: String(prerequisite._id), code: prerequisite.code, name: prerequisite.name }] : [],
        canAdd: false, blockingReasons,
      })),
    });
    assert.deepEqual(expect(await get(), 200), dto);
    assert.equal(await StudentSchedule.countDocuments(), 0);
    assert.deepEqual(await snapshot(), before);
  });

  await t.test('missing major and invalid recorded semesters yield empty reasoned DTOs, never fabricated semesters', async () => {
    const course = await makeCourse('CSEN 701');
    await offer(course);
    await Student.updateOne({ _id: student._id }, { $set: { major: null } });
    let dto = expect(await get(), 200);
    assert.deepEqual(dto.courses, []);
    assert.equal(dto.student.major, null);
    assert.ok(dto.unavailableReasons.some((reason) => /major/i.test(reason)));
    await Student.updateOne({ _id: student._id }, { $set: { major: 'CS' } });
    // Raw updates deliberately exercise malformed persisted data without Mongoose casting it.
    for (const currentSemester of [null, 0, -1, 3.5, '8', undefined]) {
      await Student.collection.updateOne({ _id: student._id }, currentSemester === undefined
        ? { $unset: { currentSemester: '' } } : { $set: { currentSemester } });
      dto = expect(await get(), 200);
      assert.deepEqual(dto.courses, []);
      assert.equal(dto.student.currentSemester, null);
      assert.ok(dto.unavailableReasons.some((reason) => /semester/i.test(reason)));
    }
  });

  await t.test('requires current major and exact current semester in the same eligibleGroups element', async () => {
    const courses = await Course.create(['CSEN 701', 'CSEN 702', 'CSEN 703', 'CSEN 704'].map((code) => courseData(code)));
    const groups = [
      [{ major: 'CS', semester: 7 }],
      [{ major: 'CS', semester: 7 }, { major: 'DMET', semester: 8 }],
      [{ major: 'CS', semester: 9 }],
      [{ major: 'DMET', semester: 7 }, { major: 'CS', semester: 8 }],
    ];
    await Promise.all(courses.map((course, index) => offer(course, { eligibleGroups: groups[index] })));
    expectCourses(expect(await get(), 200), [courses[3]]);
  });

  await t.test('uses the major-specific plan up to recorded semester without future-term advancement', async () => {
    const earlier = await makeCourse('CSEN 101', { studyPlan: [{ major: 'CS', semester: 1 }] });
    const current = await makeCourse('CSEN 801', { studyPlan: [{ major: 'CS', semester: 8 }] });
    const future = await makeCourse('CSEN 901', { studyPlan: [{ major: 'CS', semester: 9 }] });
    const shared = await makeCourse('DMET 701', {
      studyPlan: [{ major: 'CS', semester: 9 }, { major: 'DMET', semester: 7 }],
    });
    const dmet = await makeCourse('DMET 702', { studyPlan: [{ major: 'DMET', semester: 7 }] });
    await Promise.all([earlier, current, future, shared, dmet].map((course) => offer(course, {
      eligibleGroups: [{ major: 'CS', semester: 8 }, { major: 'DMET', semester: 8 }],
    })));
    assert.ok(Number(winter.academicYear.slice(0, 4)) > 2026);
    expectCourses(expect(await get(), 200), [earlier, current]);
    await Student.updateOne({ _id: student._id }, { $set: { major: 'DMET' } });
    const dto = expect(await get(), 200);
    expectCourses(dto, [shared, dmet]);
    assert.ok(dto.courses.every(({ plannedSemester }) => plannedSemester === 7));
  });

  await t.test('requires a published offering in the exact selected term and matching catalogue season', async () => {
    const [valid, draft, wrongTerm, wrongYear, wrongSeason, notOffered] = await Course.create([
      ...['CSEN 701', 'CSEN 702', 'CSEN 703', 'CSEN 704'].map((code) => courseData(code)),
      courseData('CSEN 705', { offeringSeasons: ['Spring'] }), courseData('CSEN 706'),
    ]);
    await Promise.all([
      offer(valid), offer(draft, { isPublished: false }), offer(wrongTerm, { termId: spring._id }),
      offer(wrongYear, { termId: closedWinter._id }), offer(wrongSeason),
    ]);
    const dto = expect(await get(), 200);
    expectCourses(dto, [valid]);
    assert.ok(!ids(dto).includes(String(notOffered._id)));
  });

  await t.test('excludes latest passed, failed and unattended attempts while keeping current and unattempted candidates separate from mandatory courses', async () => {
    const courses = await Course.create(['CSEN 701', 'CSEN 702', 'CSEN 703', 'CSEN 704', 'CSEN 705']
      .map((code) => courseData(code)));
    await Promise.all(courses.map((course) => offer(course)));
    // Later attempts are inserted first; insertion order must not choose the result.
    await attempt(courses[0], 'passed', '2026/2027');
    await attempt(courses[0], 'current');
    await attempt(courses[1], 'failed', '2025/2026', 'Makeup 2');
    await attempt(courses[1], 'passed');
    await attempt(courses[2], 'unattended', '2025/2026', 'Summer');
    await attempt(courses[2], 'current', '2025/2026', 'Spring');
    await attempt(courses[3], 'current', '2026/2027');
    await attempt(courses[3], 'failed', '2025/2026', 'Makeup 2');
    await attempt(courses[4], 'passed', '2026/2027', 'Spring', unassigned);
    expectCourses(expect(await get(), 200), courses.slice(3));
    const mandatory = expect(await request(`/api/mandatory-courses/students/${student.studentId}`), 200);
    assert.deepEqual(mandatory.courses.map(({ course }) => course.id).sort(), courses.slice(1, 3).map(({ _id }) => String(_id)).sort());
  });

  await t.test('requires every prerequisite to resolve and be latest-passed, including Makeup ordering', async () => {
    const first = await makeCourse('CSEN 101');
    const second = await makeCourse('CSEN 102');
    const candidate = await makeCourse('CSEN 701', { prerequisites: [first._id, second._id] });
    const unresolved = { _id: new mongoose.Types.ObjectId() };
    const broken = await makeCourse('CSEN 702', { prerequisites: [unresolved._id] });
    await offer(candidate);
    await offer(broken);
    await attempt(unresolved, 'passed');
    await attempt(first, 'passed', '2025/2026', 'Makeup 2');
    await attempt(first, 'failed', '2025/2026', 'Makeup 1');
    await attempt(second, 'passed', '2024/2025', 'Summer');
    await attempt(second, 'failed', '2025/2026', 'Winter');
    expectCourses(expect(await get(), 200), []);
    await attempt(second, 'passed', '2025/2026', 'Makeup 1');
    expectCourses(expect(await get(), 200), [candidate]);
    await attempt(first, 'current', '2026/2027', 'Winter');
    expectCourses(expect(await get(), 200), []);
  });

  await t.test('marks the deduplicated explicit and slot-derived selection union without satisfying prerequisites', async () => {
    const explicit = await makeCourse('CSEN 701');
    const slotOnly = await makeCourse('CSEN 702');
    const unselected = await makeCourse('CSEN 703');
    const dependent = await makeCourse('CSEN 704', { prerequisites: [explicit._id, slotOnly._id] });
    const offerings = await Promise.all([explicit, slotOnly, unselected, dependent].map((course) => offer(course)));
    const firstSlot = await makeSlot(offerings[0]);
    const secondSlot = await makeSlot(offerings[1]);
    const tutorial = await makeSlot(offerings[1], { type: 'Tutorial', lectureGroup: 1 });
    await makeSchedule({ selectedCourseIds: [explicit._id], slotIds: [firstSlot._id, secondSlot._id, tutorial._id] });
    await attempt(explicit, 'current');
    const dto = expect(await get(), 200);
    expectCourses(dto, [explicit, slotOnly, unselected]);
    assert.deepEqual(dto.courses.map(({ selected }) => selected), [true, true, false]);
    assert.ok(dto.courses.every(({ requiresExtraHours }) => !requiresExtraHours));
  });

  await t.test('project candidates follow shared companion types and always require extra hours', async () => {
    const allowed = await Course.create([
      courseData('CSEN 701', { creditHours: 40 }),
      ...['DE 101', 'DE 202', 'DE 303', 'DE 404', 'MNGT 601', 'HUMA 1001']
        .map((code) => courseData(code, { type: 'huma', creditHours: 2 })),
      courseData('HUMA 1002', { type: 'huma', name: 'seminar' }),
    ]);
    const unsupported = await Course.create([
      courseData('CSEN 702', { type: 'elective' }), courseData('AS 102', { type: 'huma' }),
      courseData('HUMA 1003', { type: 'huma' }), courseData('HUMA 1004', { type: 'huma', name: 'Seminar Workshop' }),
    ]);
    await Promise.all([...allowed, ...unsupported].map((course) => offer(course)));
    expectCourses(expect(await get(), 200), [...allowed, ...unsupported]);
    await makeSchedule({ bachelorProject: project() });
    const dto = expect(await get(), 200);
    expectCourses(dto, allowed);
    assert.equal(dto.bachelorProjectSelected, true);
    assert.ok(dto.courses.every(({ requiresExtraHours }) => requiresExtraHours));
    assert.deepEqual(dto.unavailableReasons, []);
  });

  await t.test('project unions deduplicate selections and enforce two-core, two-humanities and four-total limits', async () => {
    const cores = await Course.create(['CSEN 701', 'CSEN 702', 'CSEN 703'].map((code) => courseData(code)));
    const humanities = await Course.create(['DE 101', 'DE 202', 'DE 303'].map((code) => courseData(code, { type: 'huma' })));
    const offerings = await Promise.all([...cores, ...humanities].map((course) => offer(course)));
    const slot = await makeSlot(offerings[0]);
    const schedule = await makeSchedule({
      bachelorProject: project(), selectedCourseIds: cores.slice(0, 2).map(({ _id }) => _id), slotIds: [slot._id],
    });
    expectCourses(expect(await get(), 200), [...cores.slice(0, 2), ...humanities]);
    await StudentSchedule.updateOne({ _id: schedule._id }, {
      $set: { selectedCourseIds: humanities.slice(0, 2).map(({ _id }) => _id), slotIds: [] },
    });
    expectCourses(expect(await get(), 200), [...cores, ...humanities.slice(0, 2)]);
    const four = [...cores.slice(0, 2), ...humanities.slice(0, 2)];
    await StudentSchedule.updateOne({ _id: schedule._id }, { $set: { selectedCourseIds: four.map(({ _id }) => _id) } });
    const dto = expect(await get(), 200);
    expectCourses(dto, four);
    assert.ok(dto.courses.every(({ selected, requiresExtraHours }) => selected && requiresExtraHours));
    await StudentSchedule.updateOne({ _id: schedule._id }, { $push: { selectedCourseIds: cores[2]._id } });
    const invalid = expect(await get(), 200);
    assert.deepEqual(invalid.courses, []);
    assert.ok(invalid.unavailableReasons.some((reason) => /two core/i.test(reason)));
    assert.ok(invalid.unavailableReasons.some((reason) => /four courses/i.test(reason)));
  });

  await t.test('project selections with missing course, slot, offering or offering-course references fail closed', async () => {
    const candidate = await makeCourse('CSEN 701');
    await offer(candidate);
    const selected = await makeCourse('CSEN 702');
    const offering = await offer(selected);
    const slot = await makeSlot(offering);
    const schedule = await makeSchedule({ bachelorProject: project() });
    for (const missing of ['selected course', 'slot', 'offering', 'offering course']) {
      await StudentSchedule.updateOne({ _id: schedule._id }, { $set: {
        selectedCourseIds: missing === 'selected course' ? [new mongoose.Types.ObjectId()] : [],
        slotIds: missing === 'selected course' ? [] : [missing === 'slot' ? new mongoose.Types.ObjectId() : slot._id],
      } });
      if (missing === 'offering') await CourseOffering.deleteOne({ _id: offering._id });
      if (missing === 'offering course') {
        await CourseOffering.create(offering.toObject());
        await Course.deleteOne({ _id: selected._id });
      }
      const before = await snapshot();
      const dto = expect(await get(), 200);
      assert.equal(dto.bachelorProjectSelected, true);
      assert.deepEqual(dto.courses, [], missing);
      assert.ok(dto.unavailableReasons.some((reason) => /unresolved/i.test(reason)), missing);
      assert.deepEqual(await snapshot(), before);
    }
  });

  await t.test('Summer and closed-deadline terms are supported as read-only selections', async () => {
    const course = await makeCourse('CSEN 701', { offeringSeasons: ['Winter', 'Summer'] });
    await offer(course, { termId: summer._id });
    await offer(course, { termId: closedWinter._id });
    const before = await snapshot();
    for (const term of [summer, closedWinter]) {
      const dto = expect(await get(advisor, student.studentId, `termId=${term._id}`), 200);
      expectCourses(dto, [course]);
      assert.deepEqual(dto.term, { id: String(term._id), season: term.season, academicYear: term.academicYear });
      assert.deepEqual(dto.unavailableReasons, []);
    }
    assert.equal(await StudentSchedule.countDocuments(), 0);
    assert.deepEqual(await snapshot(), before);
  });

  await t.test('full capacity and empty wallet never hide candidates or mutate schedules, capacity, finances or workflow', async () => {
    const course = await makeCourse('CSEN 701');
    const offering = await offer(course);
    const slot = await makeSlot(offering, { maxCapacity: 30, assignedCount: 30 });
    const template = await ScheduleTemplate.create({
      termId: winter._id, major: 'CS', semester: 8, studyGroup: 1, slotIds: [slot._id], createdBy: coordinator._id,
    });
    await makeSchedule({
      templateId: template._id, slotIds: [slot._id], selectedCourseIds: [course._id],
      bachelorProject: project(), status: 'Processed',
    });
    await Student.updateOne({ _id: student._id }, { $set: { walletBalance: 0, gpa: 4, completedHours: 0 } });
    await WalletTransaction.create({
      studentId: student._id, type: 'debit', amount: 500, reference: 'Isolated existing payment', balanceAfter: 0,
    });
    await StudentWorkflowEvent.create({ studentId: student._id, termId: winter._id, scope: 'validation', state: 'Valid' });
    const before = await snapshot();
    const dto = expect(await get(), 200);
    expectCourses(dto, [course]);
    assert.equal(dto.courses[0].selected, true);
    assert.equal(dto.courses[0].requiresExtraHours, true);
    assert.deepEqual(expect(await get(coordinator), 200), dto);
    assert.deepEqual(await snapshot(), before);
  });

  await t.test('empty catalogue or absent published offerings are ordinary empty results without reasons', async () => {
    let dto = expect(await get(), 200);
    assert.deepEqual(dto.courses, []);
    assert.deepEqual(dto.unavailableReasons, []);
    const course = await makeCourse('CSEN 701');
    dto = expect(await get(), 200);
    assert.deepEqual(dto.courses, []);
    assert.deepEqual(dto.unavailableReasons, []);
    await offer(course);
    expectCourses(expect(await get(), 200), [course]);
    assert.equal(await StudentSchedule.countDocuments(), 0);
  });

  await t.test('selection and bachelor project state are scoped to the target student and selected term', async () => {
    const course = await makeCourse('CSEN 701');
    const offering = await offer(course);
    await offer(course, { termId: spring._id });
    const foreignSlot = await makeSlot(await offer(course, { termId: closedWinter._id }));
    const ownSlot = await makeSlot(offering);
    await makeSchedule({ termId: spring._id, selectedCourseIds: [course._id], bachelorProject: project() });
    await makeSchedule({ studentId: unassigned._id, slotIds: [ownSlot._id], bachelorProject: project() });
    const schedule = await makeSchedule({ slotIds: [foreignSlot._id] });
    const before = await snapshot();
    const dto = expect(await get(), 200);
    expectCourses(dto, [course]);
    assert.equal(dto.bachelorProjectSelected, false);
    assert.equal(dto.courses[0].selected, false);
    assert.equal(dto.courses[0].requiresExtraHours, false);
    assert.deepEqual(await snapshot(), before);
    await StudentSchedule.updateOne({ _id: schedule._id }, { $set: { bachelorProject: project() } });
    const invalid = expect(await get(), 200);
    assert.deepEqual(invalid.courses, []);
    assert.ok(invalid.unavailableReasons.length > 0);
  });
});
