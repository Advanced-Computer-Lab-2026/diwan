import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import User from '../models/user.js';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Student from '../models/student.js';
import Course from '../models/course.js';
import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import StudentSchedule from '../models/student-schedule.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import Slot from '../models/slot.js';
import ScheduleTemplate from '../models/schedule-template.js';
import WalletTransaction from '../models/wallet-transaction.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import Notification from '../models/notification.js';

test('bachelor project API on isolated MongoDB', async (t) => {
  process.env.JWT_SECRET = 'bachelor-project-isolated-test-signing-key';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  let server;
  t.after(async () => {
    try {
      if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    } finally {
      await mongoose.disconnect();
      await mongo.stop();
    }
  });
  await mongoose.connect(mongo.getUri('bachelor_project_api_test'));
  const { default: app } = await import('../app.js');
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const passwordHash = await bcrypt.hash('bachelor-project-test-password', 4);
  const staff = (fullName, email, extra = {}) => ({ fullName, email, passwordHash, ...extra });
  const admin = await Admin.create(staff('Admin', 'bachelor-admin@guc.edu.eg'));
  const coordinator = await Coordinator.create(staff('Coordinator', 'bachelor-coordinator@guc.edu.eg'));
  const advisor = await Advisor.create(staff('Advisor', 'bachelor-advisor@guc.edu.eg', { inAdvisingSystem: true }));
  const assignedAdvisor = await Advisor.create(staff('Assigned Advisor', 'bachelor-assigned@guc.edu.eg', { inAdvisingSystem: true }));
  const outsideAdvisor = await Advisor.create(staff('Outside Advisor', 'bachelor-outside@guc.edu.eg'));
  const inactiveAdvisor = await Advisor.create(staff('Inactive Advisor', 'bachelor-inactive@guc.edu.eg', {
    inAdvisingSystem: true, isActive: false,
  }));
  const inactiveCoordinator = await Coordinator.create(staff('Inactive Coordinator', 'bachelor-inactive-coordinator@guc.edu.eg', {
    isActive: false,
  }));
  const makeStudent = (number, extra = {}) => ({
    fullName: `Bachelor Student ${number}`, email: `bachelor${number}@student.guc.edu.eg`, passwordHash,
    studentId: `64-${21000 + number}`, studentType: 'Advising', major: 'CS', currentSemester: 8,
    advisorId: assignedAdvisor._id, walletBalance: 500, ...extra,
  });
  const [student, normal] = await Student.create([makeStudent(1), makeStudent(2, { studentType: 'Normal' })]);
  const instructor = await Instructor.create({ fullName: 'Bachelor Instructor', email: 'bachelor-instructor@guc.edu.eg' });
  const sharedPlan = (semester) => [{ major: 'CS', semester }, { major: 'DMET', semester }];
  const courseData = (code, semester, extra = {}) => ({
    code, name: `${code} course`, creditHours: 3, type: 'core', studyPlan: sharedPlan(semester),
    offeringSeasons: ['Winter'], createdBy: admin._id, ...extra,
  });
  const englishCodes = ['AS 102', 'SM 101', 'CPS 402', 'RPW 401'];
  const humanitiesCodes = ['DE 101', 'DE 202', 'DE 303', 'DE 404', 'MNGT 601', 'HUMA 1001'];
  const emptyCompanions = {
    courses: [], coreCount: 0, humanitiesCount: 0, totalCount: 0,
    creditHours: 0, requiresExtraHours: false, issues: [],
  };
  let english, earlyCore, lateCore, humanities, seminar, elective, otherHumanity, seminarLookalike;
  let winter, spring, summer, closedWinter;

  t.beforeEach(async () => {
    await Promise.all([
      Course, AcademicRecord, AcademicTerm, StudentSchedule, CourseOffering, Slot,
      ScheduleTemplate, WalletTransaction, StudentWorkflowEvent, Notification,
    ].map((Model) => Model.deleteMany({})));
    await Student.updateOne({ _id: student._id }, { $set: { major: 'CS', walletBalance: 500 } });
    const courses = await Course.create([
      ...englishCodes.map((code, index) => courseData(code, index + 1, { type: 'huma', creditHours: 2 })),
      ...[1, 3, 6].map((semester) => courseData(`CSEN ${semester}01`, semester)),
      ...[7, 8, 9].map((semester) => courseData(`CSEN ${semester}01`, semester, { creditHours: 4 })),
      ...humanitiesCodes.map((code) => courseData(code, 8, { type: 'huma', creditHours: 2 })),
      courseData('HUMA 1002', 8, { name: 'Seminar', type: 'huma', creditHours: 1 }),
      courseData('CSEN 1001', 10, { type: 'elective' }),
      courseData('HUMA 1003', 8, { type: 'huma' }),
      courseData('HUMA 1004', 8, { name: 'Seminar Workshop', type: 'huma' }),
    ]);
    english = courses.slice(0, 4);
    earlyCore = courses.slice(4, 7);
    lateCore = courses.slice(7, 10);
    humanities = courses.slice(10, 16);
    [seminar, elective, otherHumanity, seminarLookalike] = courses.slice(16);
    await AcademicRecord.create([...english, ...earlyCore].map((course) => ({
      studentId: student._id, courseId: course._id, academicYear: '2024/2025',
      season: 'Spring', result: 'passed', grade: 'B',
    })));
    const year = new Date().getUTCFullYear() + 2;
    const termData = (season, start, end, academicYear = `${year}/${year + 1}`) => ({
      season, academicYear, termStart: start, termEnd: end, teachingStart: start, teachingEnd: end,
      advisingDeadline: new Date(Date.now() + 30 * 86400000), swapDeadline: end, createdBy: admin._id,
    });
    // Insert out of chronological order so the API, not fixture insertion order, must sort.
    [spring, summer, winter, closedWinter] = await AcademicTerm.create([
      termData('Spring', `${year + 1}-02-01`, `${year + 1}-06-30`),
      termData('Summer', `${year + 1}-07-01`, `${year + 1}-08-31`),
      termData('Winter', `${year}-09-01`, `${year + 1}-01-31`),
      { ...termData('Winter', '2020-09-01', '2021-01-31', '2020/2021'), advisingDeadline: '2020-09-15' },
    ]);
  });

  const request = async (method, body, actor = advisor, publicId = student.studentId) => {
    const response = await fetch(`${base}/api/bachelor-projects/students/${encodeURIComponent(publicId)}`, {
      method,
      headers: {
        ...(actor ? { Cookie: `token=${jwt.sign({ id: String(actor._id), tokenVersion: 0 }, process.env.JWT_SECRET)}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    let result;
    try { result = JSON.parse(text); } catch { result = text; }
    return { status: response.status, body: result };
  };
  const get = (actor = advisor, publicId = student.studentId) => request('GET', undefined, actor, publicId);
  const put = (body, actor = advisor, publicId = student.studentId) => request('PUT', body, actor, publicId);
  const selection = (extra = {}) => ({ termId: String(winter._id), selected: true, version: null, ...extra });
  const expect = (result, status) => {
    assert.equal(result.status, status, JSON.stringify(result.body));
    return result.body;
  };
  const termRow = (dto, term = winter) => {
    const row = dto.terms.find(({ id }) => id === String(term._id));
    assert.ok(row, `Missing term ${term._id}`);
    return row;
  };
  const makeSchedule = async (extra = {}) => {
    const schedule = await StudentSchedule.create({
      studentId: student._id, termId: winter._id, templateId: null, slotIds: [],
      courseIds: [], status: 'Draft', ...extra,
    });
    if (extra.__v !== undefined) {
      // Mongoose initializes __v to zero on creation, even when supplied explicitly.
      await StudentSchedule.collection.updateOne({ _id: schedule._id }, { $set: { __v: extra.__v } });
      return StudentSchedule.findById(schedule._id);
    }
    return schedule;
  };
  const setResult = (course, result) => result === 'missing'
    ? AcademicRecord.deleteOne({ studentId: student._id, courseId: course._id })
    : AcademicRecord.collection.updateOne({ studentId: student._id, courseId: course._id }, {
      $set: { result, grade: result === 'failed' ? 'F' : null },
    });
  const attempt = (course, result, academicYear, season) => AcademicRecord.create({
    studentId: student._id, courseId: course._id, result, academicYear, season,
    grade: result === 'passed' ? 'B' : result === 'failed' ? 'F' : null,
  });
  const makeSlots = async (course, types = ['Lecture', 'Tutorial']) => {
    const offering = await CourseOffering.create({
      courseId: course._id, termId: winter._id, instructorIds: [instructor._id],
      eligibleGroups: [{ major: 'CS', semester: 8 }], isPublished: true, createdBy: admin._id,
    });
    const slots = await Slot.create(types.map((type, index) => ({
      offeringId: offering._id, type, groupNumber: 1, lectureGroup: type === 'Lecture' ? null : 1,
      sessions: [{ day: index === 0 ? 'Sunday' : 'Monday', startTime: '08:00', endTime: '10:00', room: 'B1' }],
      maxCapacity: 30, assignedCount: 7,
    })));
    return { offering, slots };
  };
  const otherCollections = async () => {
    const collections = await mongoose.connection.db.listCollections().toArray();
    return Promise.all(collections.filter(({ name }) => name !== StudentSchedule.collection.name)
      .sort((left, right) => left.name.localeCompare(right.name))
      .map(async ({ name }) => {
        const projection = [Student.collection.name, AcademicTerm.collection.name].includes(name)
          ? { updatedAt: 0, __v: 0 } : {};
        return [name, await mongoose.connection.db.collection(name).find({}, { projection }).sort({ _id: 1 }).toArray()];
      }));
  };

  await t.test('GET and PUT require active advising staff, never admins or students', async () => {
    for (const [actor, status] of [
      [null, 401], [admin, 403], [student, 403], [normal, 403], [outsideAdvisor, 403],
      [inactiveAdvisor, 401], [inactiveCoordinator, 401],
    ]) {
      expect(await get(actor), status);
      expect(await put(selection(), actor), status);
    }
    assert.equal(await StudentSchedule.countDocuments(), 0);
  });

  await t.test('advisors and coordinators can view students assigned to another advisor', async () => {
    assert.notEqual(String(student.advisorId), String(advisor._id));
    for (const actor of [advisor, assignedAdvisor, coordinator]) expect(await get(actor), 200);
  });

  await t.test('public IDs are validated and missing or normal students are not exposed', async () => {
    for (const publicId of ['not-an-id', String(student._id), '64-21001-extra']) {
      expect(await get(advisor, publicId), 400);
      expect(await put(selection(), advisor, publicId), 400);
    }
    for (const publicId of ['64-99999', normal.studentId]) {
      expect(await get(advisor, publicId), 404);
      expect(await put(selection(), advisor, publicId), 404);
    }
    assert.equal(await StudentSchedule.countDocuments(), 0);
  });

  await t.test('GET returns the DTO, all Winter/Spring terms sorted by start, and never creates schedules', async () => {
    await makeSchedule({ termId: summer._id, bachelorProject: { selectedBy: advisor._id, selectedAt: new Date() } });
    const before = await otherCollections();
    const dto = expect(await get(), 200);
    assert.deepEqual(Object.keys(dto).sort(), ['eligibility', 'student', 'terms']);
    assert.deepEqual(dto.student, { studentId: student.studentId, fullName: student.fullName });
    assert.deepEqual(dto.eligibility, {
      eligible: true, reasons: [], failedCourses: [], incompleteCourses: [], englishIncomplete: [],
    });
    assert.deepEqual(dto.terms.map(({ id }) => id), [closedWinter, winter, spring].map((term) => String(term._id)));
    for (const term of [closedWinter, winter, spring]) {
      assert.deepEqual(termRow(dto, term), {
        id: String(term._id), season: term.season, academicYear: term.academicYear,
        advisingDeadline: term.advisingDeadline.toISOString(), status: null, version: null,
        selected: false, selectedAt: null, canEdit: term !== closedWinter, companions: emptyCompanions,
      });
    }
    assert.equal(await StudentSchedule.countDocuments(), 1);
    assert.deepEqual(await otherCollections(), before);
  });

  await t.test('selection creates only a minimal Draft schedule and returns the same DTO as GET', async () => {
    const before = await otherCollections();
    const started = Date.now();
    const dto = expect(await put(selection()), 200);
    const stored = await StudentSchedule.findOne({ studentId: student._id, termId: winter._id }).lean();
    assert.ok(stored);
    assert.equal(stored.status, 'Draft');
    assert.equal(stored.templateId, null);
    assert.deepEqual(stored.slotIds, []);
    assert.deepEqual(stored.courseIds, []);
    assert.equal(stored.__v, 0);
    assert.deepEqual(Object.keys(stored.bachelorProject).sort(), ['selectedAt', 'selectedBy']);
    assert.equal(String(stored.bachelorProject.selectedBy), String(advisor._id));
    assert.ok(stored.bachelorProject.selectedAt instanceof Date);
    assert.ok(stored.bachelorProject.selectedAt.getTime() >= started);
    assert.ok(stored.bachelorProject.selectedAt.getTime() <= Date.now());
    const row = termRow(dto);
    assert.equal(row.status, 'Draft');
    assert.equal(row.version, 0);
    assert.equal(row.selected, true);
    assert.equal(row.selectedAt, stored.bachelorProject.selectedAt.toISOString());
    assert.equal(row.canEdit, true);
    assert.deepEqual(row.companions, emptyCompanions);
    assert.deepEqual(dto, expect(await get(), 200));
    assert.deepEqual(await otherCollections(), before);
    assert.equal(await StudentSchedule.countDocuments(), 1);
  });

  await t.test('coordinators can select and selection attribution uses the authenticated user', async () => {
    const dto = expect(await put(selection(), coordinator), 200);
    const stored = await StudentSchedule.findOne({ studentId: student._id }).lean();
    assert.equal(String(stored.bachelorProject.selectedBy), String(coordinator._id));
    assert.equal(termRow(dto).selected, true);
  });

  await t.test('two failed non-English early courses are eligible without requiring later courses', async () => {
    await Promise.all(earlyCore.slice(0, 2).map((course) => setResult(course, 'failed')));
    const dto = expect(await get(), 200);
    assert.equal(dto.eligibility.eligible, true);
    assert.deepEqual(dto.eligibility.failedCourses.map(({ id }) => id).sort(), earlyCore.slice(0, 2).map(({ _id }) => String(_id)).sort());
    assert.deepEqual(dto.eligibility.incompleteCourses, []);
    expect(await put(selection()), 200);
  });

  await t.test('three failed early courses block selection without writing a schedule', async () => {
    await Promise.all(earlyCore.map((course) => setResult(course, 'failed')));
    const dto = expect(await get(), 200);
    assert.equal(dto.eligibility.eligible, false);
    assert.equal(dto.eligibility.failedCourses.length, 3);
    assert.ok(dto.eligibility.reasons.length);
    expect(await put(selection()), 409);
    assert.equal(await StudentSchedule.countDocuments(), 0);
  });

  for (const result of ['missing', 'current', 'unattended', false, null]) {
    await t.test(`early course result ${String(result)} fails closed`, async () => {
      await setResult(earlyCore[0], result);
      const dto = expect(await get(), 200);
      assert.equal(dto.eligibility.eligible, false);
      assert.deepEqual(dto.eligibility.incompleteCourses.map(({ id }) => id), [String(earlyCore[0]._id)]);
      assert.ok(dto.eligibility.reasons.length);
      expect(await put(selection()), 409);
      assert.equal(await StudentSchedule.countDocuments(), 0);
    });
  }

  for (const [index, code] of englishCodes.entries()) {
    for (const result of ['failed', 'missing', 'current', 'unattended']) {
      await t.test(`${code} must be passed, not ${result}`, async () => {
        await setResult(english[index], result);
        const dto = expect(await get(), 200);
        assert.equal(dto.eligibility.eligible, false);
        assert.deepEqual(dto.eligibility.englishIncomplete.map(({ code: value }) => value), [code]);
        assert.deepEqual(dto.eligibility.failedCourses, []);
        assert.ok(dto.eligibility.reasons.length);
        expect(await put(selection()), 409);
        assert.equal(await StudentSchedule.countDocuments(), 0);
      });
    }
  }

  await t.test('no academic records or no declared major cannot establish eligibility', async () => {
    await AcademicRecord.deleteMany({ studentId: student._id });
    let dto = expect(await get(), 200);
    assert.equal(dto.eligibility.eligible, false);
    assert.equal(dto.eligibility.incompleteCourses.length, 3);
    assert.equal(dto.eligibility.englishIncomplete.length, 4);
    expect(await put(selection()), 409);
    await Student.updateOne({ _id: student._id }, { $set: { major: null } });
    dto = expect(await get(), 200);
    assert.equal(dto.eligibility.eligible, false);
    expect(await put(selection()), 409);
    assert.equal(await StudentSchedule.countDocuments(), 0);
  });

  await t.test('eligibility follows the selected major and includes semester six', async () => {
    const dmetOnly = await Course.create(courseData('DMET 601', 6, { studyPlan: [{ major: 'DMET', semester: 6 }] }));
    assert.equal(expect(await get(), 200).eligibility.eligible, true);
    await Student.updateOne({ _id: student._id }, { $set: { major: 'DMET' } });
    const dto = expect(await get(), 200);
    assert.equal(dto.eligibility.eligible, false);
    assert.deepEqual(dto.eligibility.incompleteCourses.map(({ id }) => id), [String(dmetOnly._id)]);
    expect(await put(selection()), 409);
    await attempt(dmetOnly, 'passed', '2024/2025', 'Spring');
    assert.equal(expect(await put(selection()), 200).eligibility.eligible, true);
  });

  await t.test('latest attempts use academic year and season, not insertion order or any historical pass', async () => {
    await Promise.all(earlyCore.slice(1).map((course) => setResult(course, 'failed')));
    await attempt(earlyCore[0], 'passed', '2024/2025', 'Summer');
    await attempt(earlyCore[0], 'failed', '2024/2025', 'Winter');
    assert.equal(expect(await get(), 200).eligibility.eligible, true);
    await attempt(english[3], 'failed', '2025/2026', 'Winter');
    assert.equal(expect(await get(), 200).eligibility.eligible, false);
    expect(await put(selection()), 409);
    await attempt(english[3], 'passed', '2025/2026', 'Makeup 2');
    expect(await put(selection()), 200);
  });

  await t.test('a missing English catalogue course fails closed even without an orphan record', async () => {
    await AcademicRecord.deleteOne({ studentId: student._id, courseId: english[0]._id });
    await Course.deleteOne({ _id: english[0]._id });
    const dto = expect(await get(), 200);
    assert.equal(dto.eligibility.eligible, false);
    assert.ok(dto.eligibility.reasons.length);
    expect(await put(selection()), 409);
    assert.equal(await StudentSchedule.countDocuments(), 0);
  });

  await t.test('orphan academic course references are not silently discarded', async () => {
    await attempt({ _id: new mongoose.Types.ObjectId() }, 'passed', '2024/2025', 'Spring');
    const dto = expect(await get(), 200);
    assert.equal(dto.eligibility.eligible, false);
    assert.ok(dto.eligibility.reasons.length);
    expect(await put(selection()), 409);
    assert.equal(await StudentSchedule.countDocuments(), 0);
  });

  await t.test('PUT strictly requires only termId, boolean selected, and integer-or-null version', async () => {
    const valid = selection();
    const bodies = [null, [], 'bad', 7, false, {},
      { selected: true, version: null }, { termId: valid.termId, version: null }, { termId: valid.termId, selected: true },
      ...[null, false, 123, {}, [], 'bad', 'abcdefghijkl', 'g'.repeat(24)].map((termId) => ({ ...valid, termId })),
      ...[null, 0, 1, 'true', 'false', {}, []].map((selected) => ({ ...valid, selected })),
      ...['0', false, true, -1, 0.5, {}, []].map((version) => ({ ...valid, version })),
      ...['unknown', 'studentId', 'selectedBy', 'bachelorProject', 'slotIds', 'courseIds',
        'templateId', 'status', 'walletBalance', '__v'].map((field) => ({ ...valid, [field]: null })),
    ];
    const before = await otherCollections();
    for (const body of bodies) expect(await put(body), 400);
    expect(await put(undefined), 400);
    assert.equal(await StudentSchedule.countDocuments(), 0);
    assert.deepEqual(await otherCollections(), before);
  });

  await t.test('missing terms return 404 and Summer is never selectable', async () => {
    expect(await put(selection({ termId: String(new mongoose.Types.ObjectId()) })), 404);
    expect(await put(selection({ termId: String(summer._id) })), 409);
    assert.equal(await StudentSchedule.countDocuments(), 0);
  });

  await t.test('valid hexadecimal term IDs are case-insensitive', async () => {
    const dto = expect(await put(selection({ termId: String(winter._id).toUpperCase() })), 200);
    assert.equal(termRow(dto).selected, true);
  });

  await t.test('no-schedule undo or a non-null creation version returns 409', async () => {
    expect(await put(selection({ selected: false })), 409);
    expect(await put(selection({ selected: false, version: 0 })), 409);
    expect(await put(selection({ version: 0 })), 409);
    assert.equal(await StudentSchedule.countDocuments(), 0);
  });

  await t.test('an existing schedule requires its exact version, including rejecting null', async () => {
    const schedule = await makeSchedule({ __v: 4 });
    const before = await StudentSchedule.findById(schedule._id).lean();
    for (const version of [null, 0, 3, 5]) expect(await put(selection({ version })), 409);
    assert.deepEqual(await StudentSchedule.findById(schedule._id).lean(), before);
    const dto = expect(await put(selection({ version: 4 })), 200);
    assert.equal(termRow(dto).version, 5);
    assert.equal(termRow(dto).selected, true);
  });

  for (const status of ['Ready for Student Review', 'Processed']) {
    await t.test(`${status} schedules are visible but neither selection nor undo can edit them`, async () => {
      const selectedAt = new Date('2025-01-01T12:00:00Z');
      const schedule = await makeSchedule({ status, bachelorProject: { selectedBy: advisor._id, selectedAt } });
      const before = await StudentSchedule.findById(schedule._id).lean();
      const row = termRow(expect(await get(), 200));
      assert.equal(row.status, status);
      assert.equal(row.version, 0);
      assert.equal(row.selected, true);
      assert.equal(row.selectedAt, selectedAt.toISOString());
      assert.equal(row.canEdit, false);
      for (const selected of [true, false]) expect(await put(selection({ selected, version: 0 })), 409);
      assert.deepEqual(await StudentSchedule.findById(schedule._id).lean(), before);
    });
  }

  await t.test('closed deadlines prevent creation, edits, and undo', async () => {
    expect(await put(selection({ termId: String(closedWinter._id) })), 409);
    const schedule = await makeSchedule({
      termId: closedWinter._id, bachelorProject: { selectedBy: advisor._id, selectedAt: new Date() },
    });
    const before = await StudentSchedule.findById(schedule._id).lean();
    assert.equal(termRow(expect(await get(), 200), closedWinter).canEdit, false);
    for (const selected of [true, false]) {
      expect(await put(selection({ termId: String(closedWinter._id), selected, version: 0 })), 409);
    }
    assert.deepEqual(await StudentSchedule.findById(schedule._id).lean(), before);
  });

  await t.test('a passed timestamp on the current Cairo date remains open', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-08T22:30:00Z') });
    await AcademicTerm.updateOne({ _id: winter._id }, { $set: { advisingDeadline: new Date('2026-11-08T22:00:00Z') } });
    assert.equal(termRow(expect(await get(), 200)).canEdit, true);
    expect(await put(selection()), 200);
  });

  await t.test('the previous Cairo date is closed even while UTC still has the deadline date', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-08T22:30:00Z') });
    await AcademicTerm.updateOne({ _id: winter._id }, { $set: { advisingDeadline: new Date('2026-11-08T21:59:59Z') } });
    assert.equal(termRow(expect(await get(), 200)).canEdit, false);
    expect(await put(selection()), 409);
    assert.equal(await StudentSchedule.countDocuments(), 0);
  });

  await t.test('selected courses without slots count toward all companion totals', async () => {
    const courses = [lateCore[0], lateCore[1], humanities[0], humanities[4]];
    await makeSchedule({ courseIds: courses.map(({ _id }) => _id) });
    const companions = termRow(expect(await get(), 200)).companions;
    assert.deepEqual(companions.courses.map(({ id }) => id).sort(), courses.map(({ _id }) => String(_id)).sort());
    assert.equal(companions.coreCount, 2);
    assert.equal(companions.humanitiesCount, 2);
    assert.equal(companions.totalCount, 4);
    assert.equal(companions.creditHours, 12);
    assert.equal(companions.requiresExtraHours, true);
    assert.deepEqual(companions.issues, []);
    expect(await put(selection({ version: 0 })), 200);
  });

  await t.test('slot courses and selected courses form a deduplicated union while all other data stays untouched', async () => {
    const first = await makeSlots(lateCore[0]);
    const second = await makeSlots(lateCore[1], ['Lecture']);
    const humanity = await makeSlots(humanities[0], ['Lecture']);
    const slots = [...first.slots, ...second.slots, ...humanity.slots];
    const template = await ScheduleTemplate.create({
      termId: winter._id, major: 'CS', semester: 8, lectureGroup: 1, tutorialGroup: 1,
      slotIds: slots.map(({ _id }) => _id), createdBy: coordinator._id,
    });
    const schedule = await makeSchedule({
      templateId: template._id, slotIds: slots.map(({ _id }) => _id), __v: 6,
      courseIds: [lateCore[0]._id, humanities[0]._id, humanities[4]._id],
    });
    await WalletTransaction.create({
      studentId: student._id, type: 'credit', amount: 500, reference: 'Existing isolated test credit', balanceAfter: 500,
    });
    await StudentWorkflowEvent.create({
      studentId: student._id, termId: winter._id, scope: 'validation', state: 'Valid',
    });
    const before = await StudentSchedule.findById(schedule._id).lean();
    const untouched = await otherCollections();
    const dto = expect(await put(selection({ version: 6 })), 200);
    const companions = termRow(dto).companions;
    assert.equal(companions.coreCount, 2);
    assert.equal(companions.humanitiesCount, 2);
    assert.equal(companions.totalCount, 4);
    assert.equal(companions.creditHours, 12);
    assert.equal(companions.requiresExtraHours, true);
    assert.deepEqual(companions.issues, []);
    assert.deepEqual(companions.courses.map(({ id }) => id).sort(),
      [lateCore[0], lateCore[1], humanities[0], humanities[4]].map(({ _id }) => String(_id)).sort());
    const after = await StudentSchedule.findById(schedule._id).lean();
    const { bachelorProject: beforeProject, __v: beforeVersion, updatedAt: beforeUpdated, ...beforeFields } = before;
    const { bachelorProject: afterProject, __v: afterVersion, updatedAt: afterUpdated, ...afterFields } = after;
    assert.deepEqual(afterFields, beforeFields);
    assert.equal(beforeProject, null);
    assert.equal(beforeVersion, 6);
    assert.equal(afterVersion, 7);
    assert.equal(String(afterProject.selectedBy), String(advisor._id));
    assert.ok(afterUpdated >= beforeUpdated);
    assert.deepEqual(await otherCollections(), untouched);
    assert.deepEqual(dto, expect(await get(), 200));
    const undone = expect(await put(selection({ selected: false, version: 7 })), 200);
    const cleared = await StudentSchedule.findById(schedule._id).lean();
    assert.equal(cleared.bachelorProject, null);
    assert.equal(cleared.__v, 8);
    assert.deepEqual(cleared.slotIds, before.slotIds);
    assert.deepEqual(cleared.courseIds, before.courseIds);
    assert.equal(String(cleared.templateId), String(template._id));
    assert.equal(termRow(undone).selected, false);
    assert.equal(termRow(undone).selectedAt, null);
    assert.deepEqual(await otherCollections(), untouched);
  });

  await t.test('slot-only courses are counted even when courseIds is empty', async () => {
    const { slots } = await makeSlots(lateCore[0]);
    await makeSchedule({ slotIds: slots.map(({ _id }) => _id) });
    const dto = expect(await put(selection({ version: 0 })), 200);
    const companions = termRow(dto).companions;
    assert.equal(companions.coreCount, 1);
    assert.equal(companions.totalCount, 1);
    assert.equal(companions.creditHours, 4);
    assert.deepEqual(companions.courses.map(({ id }) => id), [String(lateCore[0]._id)]);
    assert.deepEqual(companions.issues, []);
  });

  for (const [index, code] of [...humanitiesCodes, 'Seminar'].entries()) {
    await t.test(`${code} is an allowed humanities companion`, async () => {
      const course = index < humanitiesCodes.length ? humanities[index] : seminar;
      await makeSchedule({ courseIds: [course._id] });
      const dto = expect(await put(selection({ version: 0 })), 200);
      const companions = termRow(dto).companions;
      assert.equal(companions.coreCount, 0);
      assert.equal(companions.humanitiesCount, 1);
      assert.equal(companions.totalCount, 1);
      assert.equal(companions.creditHours, course.creditHours);
      assert.equal(companions.requiresExtraHours, true);
      assert.deepEqual(companions.issues, []);
    });
  }

  for (const kind of ['three core', 'three humanities', 'five total', 'elective', 'other humanities', 'Seminar lookalike']) {
    await t.test(`${kind} companions block selection without changing the Draft`, async () => {
      const courses = {
        'three core': lateCore,
        'three humanities': humanities.slice(0, 3),
        'five total': [...lateCore, ...humanities.slice(0, 2)],
        elective: [elective],
        'other humanities': [otherHumanity],
        'Seminar lookalike': [seminarLookalike],
      }[kind];
      const schedule = await makeSchedule({ courseIds: courses.map(({ _id }) => _id) });
      const before = await StudentSchedule.findById(schedule._id).lean();
      const companions = termRow(expect(await get(), 200)).companions;
      assert.equal(companions.totalCount, courses.length);
      assert.ok(companions.issues.length);
      expect(await put(selection({ version: 0 })), 409);
      assert.deepEqual(await StudentSchedule.findById(schedule._id).lean(), before);
    });
  }

  await t.test('the exact Seminar name is case-insensitive for humanities classification', async () => {
    await Course.updateOne({ _id: seminar._id }, { $set: { name: 'seminar' } });
    await makeSchedule({ courseIds: [seminar._id] });
    const companions = termRow(expect(await get(), 200)).companions;
    assert.equal(companions.coreCount, 0);
    assert.equal(companions.humanitiesCount, 1);
    assert.equal(companions.totalCount, 1);
    assert.equal(companions.courses[0].name, 'seminar');
    assert.equal(companions.courses[0].category, 'humanities');
    assert.deepEqual(companions.issues, []);
    const dto = expect(await put(selection({ version: 0 })), 200);
    assert.equal(termRow(dto).selected, true);
    assert.deepEqual(termRow(dto).companions, companions);
  });

  for (const missing of ['selected course', 'deleted selected course', 'slot', 'offering', 'offering course']) {
    await t.test(`missing ${missing} references fail closed`, async () => {
      let schedule;
      if (missing === 'selected course' || missing === 'deleted selected course') {
        const id = missing === 'selected course' ? new mongoose.Types.ObjectId() : lateCore[0]._id;
        schedule = await makeSchedule({ courseIds: [id] });
        if (missing === 'deleted selected course') await Course.deleteOne({ _id: id });
      } else if (missing === 'slot') {
        schedule = await makeSchedule({ slotIds: [new mongoose.Types.ObjectId()] });
      } else {
        const { offering, slots } = await makeSlots(lateCore[0]);
        schedule = await makeSchedule({ slotIds: slots.map(({ _id }) => _id) });
        if (missing === 'offering') await CourseOffering.deleteOne({ _id: offering._id });
        else await Course.deleteOne({ _id: lateCore[0]._id });
      }
      const before = await StudentSchedule.findById(schedule._id).lean();
      const dto = expect(await get(), 200);
      assert.equal(dto.eligibility.eligible, true);
      assert.ok(termRow(dto).companions.issues.length);
      expect(await put(selection({ version: 0 })), 409);
      assert.deepEqual(await StudentSchedule.findById(schedule._id).lean(), before);
    });
  }

  for (const invalid of ['academic eligibility', 'companions']) {
    await t.test(`undo remains possible after ${invalid} becomes invalid`, async () => {
      expect(await put(selection()), 200);
      if (invalid === 'academic eligibility') await setResult(english[3], 'failed');
      else await StudentSchedule.updateOne({ studentId: student._id, termId: winter._id }, {
        $set: { courseIds: [new mongoose.Types.ObjectId()] },
      });
      const before = await otherCollections();
      const dto = expect(await put(selection({ selected: false, version: 0 })), 200);
      assert.equal(termRow(dto).selected, false);
      assert.equal(termRow(dto).selectedAt, null);
      assert.equal(termRow(dto).version, 1);
      if (invalid === 'academic eligibility') assert.equal(dto.eligibility.eligible, false);
      else assert.ok(termRow(dto).companions.issues.length);
      const stored = await StudentSchedule.findOne({ studentId: student._id, termId: winter._id }).lean();
      assert.equal(stored.bachelorProject, null);
      assert.equal(stored.status, 'Draft');
      assert.deepEqual(await otherCollections(), before);
      assert.deepEqual(dto, expect(await get(), 200));
    });
  }

  await t.test('Winter and Spring selection race leaves exactly one project for the academic year', async () => {
    const results = await Promise.all([
      put(selection(), advisor),
      put(selection({ termId: String(spring._id) }), coordinator),
    ]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409], JSON.stringify(results));
    assert.equal(await StudentSchedule.countDocuments({ studentId: student._id, bachelorProject: { $ne: null } }), 1);
    assert.match(results.find(({ status }) => status === 409).body.message, /already selected/);
  });

  await t.test('removing the first season permits selecting the other season without deleting either draft', async () => {
    const first = expect(await put(selection()), 200);
    expect(await put(selection({ termId: String(spring._id) })), 409);
    expect(await put(selection({ selected: false, version: termRow(first).version })), 200);
    const second = expect(await put(selection({ termId: String(spring._id) })), 200);
    assert.equal(termRow(second, winter).selected, false);
    assert.equal(termRow(second, spring).selected, true);
    assert.equal(await StudentSchedule.countDocuments({ studentId: student._id }), 2);
  });

  await t.test('concurrent creation yields exactly one 200 and one 409, never duplicate schedules', async () => {
    const untouched = await otherCollections();
    const results = await Promise.all([put(selection(), advisor), put(selection(), coordinator)]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409], JSON.stringify(results));
    const schedules = await StudentSchedule.find({ studentId: student._id, termId: winter._id }).lean();
    assert.equal(schedules.length, 1);
    assert.equal(schedules[0].__v, 0);
    assert.ok([String(advisor._id), String(coordinator._id)].includes(String(schedules[0].bachelorProject.selectedBy)));
    assert.equal(termRow(results.find(({ status }) => status === 200).body).selected, true);
    assert.deepEqual(await otherCollections(), untouched);
  });

  await t.test('concurrent stale writes yield exactly one 200 and one 409 with one version increment', async () => {
    const schedule = await makeSchedule({ __v: 3 });
    const untouched = await otherCollections();
    const body = selection({ version: 3 });
    const results = await Promise.all([put(body, advisor), put(body, coordinator)]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409], JSON.stringify(results));
    const stored = await StudentSchedule.findById(schedule._id).lean();
    assert.equal(stored.__v, 4);
    assert.equal(stored.status, 'Draft');
    assert.ok(stored.bachelorProject);
    assert.equal(await StudentSchedule.countDocuments(), 1);
    assert.deepEqual(await otherCollections(), untouched);
  });
});
