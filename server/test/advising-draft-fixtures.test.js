import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import User from '../models/user.js';
import WalletTransaction from '../models/wallet-transaction.js';
import offeringRoutes from '../routes/course-offering-routes.js';
import eligibleCourseRoutes from '../routes/eligible-course-routes.js';
import scheduleRoutes from '../routes/schedule-routes.js';
import { createAdvisingDraftFixtures } from '../test-support/advising-draft-fixtures.js';
import { advisingDraftQaPeriods, advisingDraftQaStudents, advisingDraftQaTerm } from '../test-support/data/advising-draft-qa.js';
import { courses } from '../seed/data/courses.js';
import { admin, advisors, coordinator } from '../seed/data/users.js';
import { bachelorCompanions, bachelorEligibility } from '../utils/bachelor-project.js';
import { WEEK_DAYS } from '../utils/schedule-view.js';
import { isDeadlineOpen, validateTermBody } from '../validators/catalogue-validators.js';

const runNode = promisify(execFile);
const PASSWORD = 'isolated-qa-fixture-password';
const snapshot = async () => {
  const collections = await mongoose.connection.db.listCollections().toArray();
  return Promise.all(collections.sort((a, b) => a.name.localeCompare(b.name)).map(async ({ name }) => [
    name, await mongoose.connection.db.collection(name).find().sort({ _id: 1 }).toArray(),
  ]));
};
const assertPreserved = (before, after) => {
  const collections = new Map(after);
  for (const [name, docs] of before) {
    const actual = new Map(collections.get(name).map((doc) => [String(doc._id), doc]));
    for (const doc of docs) assert.deepEqual(actual.get(String(doc._id)), doc, `${name}/${doc._id} was changed`);
  }
};

// Req 73-74: fixtures simulate persisted Group 3 output only in isolated tests, never the development database.
test('test-only advising draft fixtures on isolated standalone MongoDB', async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'advising-qa-isolated-test-signing-key';
  const mongo = await MongoMemoryServer.create();
  let server;
  t.after(async () => {
    try {
      if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    } finally {
      try { await mongoose.disconnect(); } finally { await mongo.stop(); }
    }
  });
  const app = express();
  app.use(express.json(), cookieParser());
  app.use('/api/course-offerings', offeringRoutes);
  app.use('/api/eligible-courses', eligibleCourseRoutes);
  app.use('/api/schedules', scheduleRoutes);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  let sequence = 0;
  let mona, tarek, rania, originalStudent, originalTerm, courseByCode;
  const setup = async () => {
    await mongoose.disconnect();
    await mongoose.connect(mongo.getUri(`advising_qa_${++sequence}`));
    const models = Object.values(mongoose.models);
    const collections = [...new Map(models.map((Model) => [Model.collection.name, Model])).values()];
    await Promise.all(collections.map((Model) => Model.createCollection()));
    await Promise.all(models.map((Model) => Model.createIndexes()));
    mona = await Admin.create({ ...admin, passwordHash: 'unchanged-admin-hash', tokenVersion: 2 });
    tarek = await Coordinator.create({ ...coordinator, passwordHash: 'unchanged-coordinator-hash' });
    rania = await Advisor.create({ ...advisors[0], passwordHash: 'unchanged-advisor-hash', addedBy: tarek._id });
    const ids = new Map(courses.map(({ code }) => [code, new mongoose.Types.ObjectId()]));
    await Course.insertMany(courses.map((course) => ({
      ...course, _id: ids.get(course.code), prerequisites: course.prerequisites.map((code) => ids.get(code)), createdBy: mona._id,
    })));
    courseByCode = new Map((await Course.find().lean()).map((course) => [course.code, course]));
    originalStudent = await Student.create({
      fullName: 'Existing Student', email: 'existing.qa-test@student.guc.edu.eg', studentId: '64-99123',
      passwordHash: 'unchanged-existing-student-hash', studentType: 'Advising', major: 'CS',
      currentSemester: 5, gpa: 2, walletBalance: 300, completedHours: 6, advisorId: rania._id,
      assignedBy: tarek._id, advisorHistory: [{ advisorId: rania._id, assignedBy: tarek._id }],
    });
    [originalTerm] = await AcademicTerm.create(['2026/2027', '2028/2029'].map((academicYear) => ({
      ...advisingDraftQaTerm, academicYear, termStart: `${academicYear.slice(0, 4)}-09-01`,
      teachingStart: `${academicYear.slice(0, 4)}-09-15`, teachingEnd: `${academicYear.slice(5)}-01-15`,
      termEnd: `${academicYear.slice(5)}-01-31`, advisingDeadline: `${academicYear.slice(0, 4)}-09-30`,
      swapDeadline: `${academicYear.slice(0, 4)}-10-15`, createdBy: mona._id,
    })));
    const instructor = await Instructor.create({ fullName: 'Amr Fathy', email: 'amr.fathy@guc.edu.eg' });
    const offering = await CourseOffering.create({
      courseId: ids.get('CSEN 501'), termId: originalTerm._id, instructorIds: [instructor._id],
      eligibleGroups: [{ major: 'CS', semester: 5 }], isPublished: true, createdBy: mona._id,
    });
    const slot = await Slot.create({
      offeringId: offering._id, type: 'Lecture', groupNumber: 1, maxCapacity: 20, assignedCount: 1,
      sessions: [{ day: 'Saturday', startTime: '08:15', endTime: '09:45', room: 'Existing room' }],
    });
    await StudentSchedule.create({
      studentId: originalStudent._id, termId: originalTerm._id, status: 'Processed',
      selectedCourseIds: [ids.get('CSEN 501')], slotIds: [slot._id],
    });
    await AcademicRecord.create({
      studentId: originalStudent._id, courseId: ids.get('CSEN 102'), academicYear: '2024/2025',
      season: 'Winter', result: 'passed', grade: '2.0',
    });
    await WalletTransaction.create({ studentId: originalStudent._id, type: 'credit', amount: 300, balanceAfter: 300, reference: 'Existing history' });
    await mongoose.connection.db.collection('unrelated_history').insertOne({ event: 'Must survive', counter: 17 });
  };
  t.beforeEach(setup);
  const createFixtures = (password = PASSWORD) => createAdvisingDraftFixtures({ password });
  const call = async (path, actor, payload) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method: payload === undefined ? 'GET' : 'POST',
      headers: {
        Cookie: `token=${jwt.sign({ id: String(actor._id), tokenVersion: actor.tokenVersion ?? 0 }, process.env.JWT_SECRET)}`,
        ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
      signal: AbortSignal.timeout(15000),
    });
    const body = await response.json();
    assert.equal(response.status, 200, JSON.stringify(body));
    return body;
  };

  await t.test('inserts only labelled fixtures and preserves every preexisting record, deadline, password and counter', async () => {
    const before = await snapshot();
    const report = await createFixtures();
    assertPreserved(before, await snapshot());
    assert.deepEqual(Object.fromEntries(Object.entries(report.counts).map(([name, counts]) => [name, counts.inserted])), {
      academicterms: 1, instructors: 1, users: 5, academicrecords: 175, studentschedules: 5, slots: 24, courseofferings: 13,
    });
    assert.equal(report.term.name, 'Winter 2030/2031 (QA)');
    assert.match(report.offeringsUrl, new RegExp(report.term.id));
    assert.equal(report.students.length, 5);
    for (const student of report.students) {
      assert.match(student.fullName, /^QA /);
      assert.match(student.email, /^qa\.draft\./);
      assert.equal(student.editableUrl, `/eligible-courses/${student.studentId}?termId=${report.term.id}`);
    }
    assert.equal(JSON.stringify(report).includes(PASSWORD), false);
    assert.equal(JSON.stringify(report).includes('passwordHash'), false);
    assert.equal(await WalletTransaction.countDocuments(), 1);
  });

  await t.test('represents persisted incomplete drafts, complete curriculum histories and no stored virtuals', async () => {
    const report = await createFixtures();
    for (const profile of advisingDraftQaStudents) {
      const student = await Student.collection.findOne({ studentId: profile.studentId });
      assert.equal(student.studentType, 'Advising');
      assert.equal(student.major, 'CS');
      assert.equal(student.gpa, profile.gpa);
      assert.equal(await bcrypt.compare(PASSWORD, student.passwordHash), true);
      assert.equal(String(student.advisorId), String(rania._id));
      const schedule = await StudentSchedule.collection.findOne({ studentId: student._id });
      assert.equal(String(schedule.termId), report.term.id);
      assert.equal(schedule.status, 'Draft');
      assert.equal(schedule.__v, 0);
      assert.deepEqual(schedule.slotIds, []);
      assert.deepEqual(schedule.selectedCourseIds.map(String), profile.selected.map((code) => String(courseByCode.get(code)._id)));
      const records = await AcademicRecord.find({ studentId: student._id }).lean();
      const expected = [...courseByCode.values()].filter(({ code, studyPlan }) => profile.additionalPassed?.includes(code) ||
        studyPlan.some(({ major, semester }) => major === 'CS' && semester <= profile.completedThrough));
      assert.deepEqual(records.map(({ courseId }) => String(courseId)).sort(), expected.map(({ _id }) => String(_id)).sort());
      assert.equal(new Set(records.map(({ courseId }) => String(courseId))).size, records.length);
      assert.equal(student.completedHours, expected.filter(({ code }) => !profile.failed?.includes(code)).reduce((sum, course) => sum + course.creditHours, 0));
      for (const record of records) {
        const course = expected.find(({ _id }) => String(_id) === String(record.courseId));
        const failed = profile.failed?.includes(course.code) === true;
        assert.equal(record.result, failed ? 'failed' : 'passed');
        assert.equal(record.grade, failed ? '5.0' : '2.0');
        assert.match(record.academicYear, /^20\d\d\/20\d\d$/);
        assert.equal(Number(record.academicYear.slice(5)), Number(record.academicYear.slice(0, 4)) + 1);
        assert.ok(Number(record.academicYear.slice(5)) <= 2026);
      }
      assert.equal(student.academicStanding, undefined);
      assert.equal(student.id, undefined);
      if (profile.bachelorProject) {
        assert.equal(String(schedule.bachelorProject.selectedBy), String(rania._id));
        assert.equal(schedule.bachelorProject.selectedAt.getTime(), schedule.createdAt.getTime());
        assert.equal(bachelorEligibility({ major: 'CS', courses: [...courseByCode.values()], records }).eligible, true);
        const companions = bachelorCompanions(profile.selected.map((code) => courseByCode.get(code)));
        assert.equal(companions.creditHours, 12);
        assert.equal(companions.requiresExtraHours, true);
        assert.deepEqual(companions.issues, []);
      } else assert.equal(schedule.bachelorProject, null);
    }
    for (const [, docs] of await snapshot()) {
      for (const doc of docs) {
        assert.equal(doc.remainingCapacity, undefined);
        assert.equal(doc.allowedCreditHours, undefined);
        assert.equal(doc.requiredExtraCreditHours, undefined);
      }
    }
    const term = await AcademicTerm.findById(report.term.id).lean();
    assert.equal(isDeadlineOpen(term.advisingDeadline), true);
    const body = Object.fromEntries(Object.entries(advisingDraftQaTerm).map(([key, value]) => [key, value instanceof Date ? value.toISOString().slice(0, 10) : value]));
    assert.deepEqual(validateTermBody(body).details, []);
  });

  await t.test('Admin HTTP publication readiness is true for every complete QA offering and all 27 sessions are conflict-free', async () => {
    const report = await createFixtures();
    const offerings = await call(`/api/course-offerings?termId=${report.term.id}`, mona);
    assert.equal(offerings.length, 13);
    const sessionKeys = new Set();
    for (const offering of offerings) {
      assert.equal(offering.isPublished, true);
      assert.deepEqual(offering.publicationReadiness, { ready: true, blockers: [] });
      const detail = await call(`/api/course-offerings/${offering._id}`, mona);
      assert.equal(detail.publicationReadiness.ready, true);
      const semester = offering.courseId.studyPlan.find(({ major }) => major === 'CS').semester;
      assert.deepEqual(offering.eligibleGroups, [5, 9].filter((cohort) => semester <= cohort).map((cohort) => ({ major: 'CS', semester: cohort })));
      for (const slot of offering.slots) {
        assert.equal(slot.maxCapacity, 20);
        assert.equal(slot.assignedCount, 0);
        assert.equal(slot.sessions.length, offering.expectedSessionCounts[slot.type]);
        const raw = await Slot.collection.findOne({ _id: new mongoose.Types.ObjectId(slot._id) });
        assert.equal(raw.remainingCapacity, undefined);
        assert.equal(raw.id, undefined);
        assert.equal(raw.__v, 0);
        await new Slot(raw).validate();
        for (const session of slot.sessions) {
          assert.ok(WEEK_DAYS.includes(session.day));
          assert.ok(advisingDraftQaPeriods.some(([start, end]) => start === session.startTime && end === session.endTime));
          assert.match(session.room, /^QA-DRAFT-/);
          const key = `${session.day}:${session.startTime}`;
          assert.equal(sessionKeys.has(key), false, 'One instructor cannot teach overlapping QA sessions');
          sessionKeys.add(key);
        }
      }
    }
    assert.equal(sessionKeys.size, 27);
  });

  await t.test('existing editing reads expose the expected budgets, eligible additions, repair states and missing-GPA cleanup', async () => {
    const report = await createFixtures();
    for (const [index, allowed, selected, remaining, extra] of [[0, 30, 4, 26, 0], [1, 23, 18, 5, 0], [2, 24, 28, 0, 4], [3, 24, 12, 12, 12], [4, null, 4, null, null]]) {
      const view = await call(`/api/eligible-courses/students/${report.students[index].studentId}?termId=${report.term.id}`, rania);
      assert.equal(view.draft.version, 0);
      assert.equal(view.draft.allowedCreditHours, allowed);
      assert.equal(view.draft.selectedCreditHours, selected);
      assert.equal(view.draft.remainingCreditHours, remaining);
      assert.equal(view.draft.extraCreditHoursRequired, extra);
      assert.equal(view.draft.activatedExtraCreditHours, null);
      assert.equal(view.draft.canRemove, true);
      if (index === 0) {
        for (const code of ['CSEN 501', 'CSEN 503', 'CSEN 605']) assert.equal(view.courses.find((course) => course.code === code)?.canAdd, true);
      }
      if (index === 2) assert.equal(selected - allowed, 4);
      if (index === 2 || index === 3 || index === 4) assert.equal(view.draft.canAdd, false);
      if (index === 3) assert.match(view.draft.blockingReasons.join(' '), /activation is unavailable/);
      if (index === 4) assert.equal(view.selectedCourses[0].canRemove, true);
    }
  });

  await t.test('accepts live AS 102 hours and CS semester without changing the course or any QA budget profile', async () => {
    await Course.updateOne({ code: 'AS 102' }, { $set: {
      creditHours: 6, studyPlan: [{ major: 'CS', semester: 3 }, { major: 'DMET', semester: 1 }],
    } });
    const english = await Course.collection.findOne({ code: 'AS 102' });
    const before = await snapshot();
    const catalogue = await Course.find().lean();
    const report = await createFixtures();
    assertPreserved(before, await snapshot());
    assert.deepEqual(await Course.collection.findOne({ _id: english._id }), english);
    for (const [index, allowed, selected, remaining, extra] of [[0, 30, 4, 26, 0], [1, 23, 18, 5, 0], [2, 24, 28, 0, 4], [3, 24, 12, 12, 12], [4, null, 4, null, null]]) {
      const profile = advisingDraftQaStudents[index];
      const student = await Student.findOne({ studentId: profile.studentId }).lean();
      const originalCompletedHours = [...courseByCode.values()].filter(({ code, studyPlan }) =>
        !profile.failed?.includes(code) && (profile.additionalPassed?.includes(code) ||
          studyPlan.some(({ major, semester }) => major === 'CS' && semester <= profile.completedThrough)))
        .reduce((sum, course) => sum + course.creditHours, 0);
      assert.equal(student.completedHours, originalCompletedHours + 4);
      assert.equal(student.currentSemester, profile.currentSemester);
      assert.equal(student.gpa, profile.gpa);
      const records = await AcademicRecord.find({ studentId: student._id }).lean();
      const record = records.find(({ courseId }) => String(courseId) === String(english._id));
      assert.equal(record.result, 'passed');
      assert.equal(record.grade, '2.0');
      assert.equal(record.academicYear, '2023/2024');
      assert.equal(record.season, 'Winter');
      const view = await call(`/api/eligible-courses/students/${student.studentId}?termId=${report.term.id}`, rania);
      assert.equal(view.draft.allowedCreditHours, allowed);
      assert.equal(view.draft.selectedCreditHours, selected);
      assert.equal(view.draft.remainingCreditHours, remaining);
      assert.equal(view.draft.extraCreditHoursRequired, extra);
      assert.equal(view.draft.activatedExtraCreditHours, null);
      if (index === 0) assert.equal(view.courses.find(({ code }) => code === 'CSEN 501')?.canAdd, true);
      if (profile.bachelorProject) assert.equal(bachelorEligibility({ major: 'CS', courses: catalogue, records }).eligible, true);
    }
    const after = await snapshot();
    await createFixtures();
    assert.deepEqual(await snapshot(), after);
    const added = await call(`/api/schedules/students/${report.students[0].studentId}/courses`, rania, {
      termId: report.term.id, courseId: String(courseByCode.get('CSEN 501')._id), version: 0,
    });
    assert.equal(added.draft.version, 1);
    assert.equal(added.draft.selectedCreditHours, 10);
    assert.equal(added.draft.remainingCreditHours, 20);
    assert.equal(added.selectedCourses.find(({ code }) => code === 'CSEN 501')?.explicitlySelected, true);
    assertPreserved(before, await snapshot());
  });

  await t.test('bachelor history passes all four English courses even outside the live CS semester 1-6 plan', async () => {
    for (const [code, studyPlan] of [
      ['AS 102', [{ major: 'CS', semester: 9 }, { major: 'DMET', semester: 1 }]],
      ['SM 101', [{ major: 'DMET', semester: 2 }]],
      ['CPS 402', [{ major: 'CS', semester: 10 }, { major: 'DMET', semester: 3 }]],
      ['RPW 401', [{ major: 'DMET', semester: 4 }]],
    ]) await Course.updateOne({ code }, { $set: { studyPlan } });
    await Course.updateOne({ code: 'CSEN 403' }, { $set: { code: 'CSEN 499' } });
    const before = await snapshot();
    await createFixtures();
    assertPreserved(before, await snapshot());
    const catalogue = await Course.find().lean();
    const student = await Student.findOne({ studentId: '99-73004' }).lean();
    const records = await AcademicRecord.find({ studentId: student._id }).lean();
    for (const [code, academicYear, season] of [
      ['AS 102', '2026/2027', 'Winter'], ['SM 101', '2022/2023', 'Spring'],
      ['CPS 402', '2026/2027', 'Spring'], ['RPW 401', '2023/2024', 'Spring'],
    ]) {
      const course = catalogue.find((course) => course.code === code);
      const matches = records.filter(({ courseId }) => String(courseId) === String(course._id));
      assert.equal(matches.length, 1);
      assert.equal(matches[0].result, 'passed');
      assert.equal(matches[0].grade, '2.0');
      assert.equal(matches[0].academicYear, academicYear);
      assert.equal(matches[0].season, season);
    }
    assert.equal(bachelorEligibility({ major: 'CS', courses: catalogue, records }).eligible, true);
    const actualHours = records.filter(({ result }) => result === 'passed').reduce((sum, record) =>
      sum + catalogue.find(({ _id }) => String(_id) === String(record.courseId)).creditHours, 0);
    assert.equal(student.completedHours, actualHours);
  });

  await t.test('an unchanged rerun is an exact all-database no-op, including timestamps and password hashes', async () => {
    await createFixtures();
    const before = await snapshot();
    const report = await createFixtures('different-password-must-not-reset-qa');
    assert.deepEqual(await snapshot(), before);
    assert.ok(Object.values(report.counts).every(({ inserted, preserved }) => inserted === 0 && preserved > 0));
  });

  await t.test('manual QA edits to identities-independent states, histories, passwords, counters and dates survive exactly', async () => {
    const report = await createFixtures();
    const student = await Student.findOne({ studentId: '99-73001' }).lean();
    const schedule = await StudentSchedule.findOne({ studentId: student._id }).lean();
    const offering = await CourseOffering.findOne({ termId: report.term.id }).lean();
    const slot = await Slot.findOne({ offeringId: offering._id }).lean();
    const editedAt = new Date('2026-02-03T04:05:06Z');
    await Student.collection.updateOne({ _id: student._id }, { $set: { fullName: 'QA Manually Edited', gpa: 3.9, passwordHash: 'manually-changed-hash', walletBalance: 7, updatedAt: editedAt } });
    await StudentSchedule.collection.updateOne({ _id: schedule._id }, { $set: { selectedCourseIds: [], status: 'Ready for Student Review', __v: 7, updatedAt: editedAt } });
    await CourseOffering.collection.updateOne({ _id: offering._id }, { $set: { isPublished: false, updatedAt: editedAt } });
    await Slot.collection.updateOne({ _id: slot._id }, { $set: { maxCapacity: 25, assignedCount: 2, updatedAt: editedAt } });
    await AcademicTerm.collection.updateOne({ _id: new mongoose.Types.ObjectId(report.term.id) }, { $set: { advisingDeadline: new Date('2030-09-20'), updatedAt: editedAt } });
    await AcademicRecord.collection.updateOne({ studentId: student._id }, { $set: { grade: '1.0', updatedAt: editedAt } });
    const before = await snapshot();
    const rerun = await createFixtures();
    assert.deepEqual(await snapshot(), before);
    assert.equal(rerun.students[0].fullName, 'QA Manually Edited');
    assert.ok(rerun.warnings.some((warning) => warning.includes('courseofferings')));
  });

  await t.test('every non-test environment, absent password, invalid catalogue and actor mismatch fail before any writes', async (t) => {
    let before = await snapshot();
    const read = t.mock.method(mongoose.Query.prototype, 'exec', () => assert.fail('Non-test environments must be refused before querying'));
    try {
      for (const environment of [undefined, '', 'development', 'production', 'staging', 'Test', 'TEST', ' test', 'test ']) {
        if (environment === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = environment;
        await assert.rejects(createFixtures(), /test/i);
        assert.deepEqual(await snapshot(), before);
      }
      assert.equal(read.mock.callCount(), 0);
    } finally {
      process.env.NODE_ENV = 'test';
      read.mock.restore();
    }
    await assert.rejects(createFixtures(''), /password/i);
    assert.deepEqual(await snapshot(), before);
    for (const mutation of [
      () => Course.collection.updateOne({ code: 'MATH 501' }, { $set: { code: 'MATH 599' } }),
      () => Course.collection.updateOne({ code: 'MATH 501' }, { $set: { creditHours: 6 } }),
      () => Course.collection.updateOne({ code: 'MATH 501' }, { $set: { studyPlan: [{ major: 'CS', semester: 3 }] } }),
      () => Course.collection.updateOne({ code: 'CSEN 501' }, { $set: { lectureHours: 3 } }),
      () => Course.collection.updateOne({ code: 'AS 102' }, { $set: { creditHours: -1 } }),
      () => Course.collection.updateOne({ code: 'AS 102' }, { $set: { studyPlan: [{ major: 'CS', semester: 0 }] } }),
      () => Course.collection.updateOne({ code: 'AS 102' }, { $set: { code: 'AS 199' } }),
      () => User.collection.updateOne({ _id: rania._id }, { $set: { inAdvisingSystem: false } }),
    ]) {
      await setup();
      await mutation();
      before = await snapshot();
      await assert.rejects(createFixtures(), /Advising QA:/);
      assert.deepEqual(await snapshot(), before);
    }
  });

  await t.test('public ID, email, role, deterministic ID, term-year and offering compound collisions refuse rather than adopt or reset', async () => {
    for (const collision of ['publicId', 'email', 'role', 'id', 'term', 'termId', 'instructor', 'offering', 'slot', 'schedule', 'record']) {
      await setup();
      if (collision === 'publicId' || collision === 'email') {
        await Student.create({
          fullName: 'Not a QA-owned identity', email: collision === 'email' ? advisingDraftQaStudents[0].email : 'collision@student.guc.edu.eg',
          studentId: collision === 'publicId' ? advisingDraftQaStudents[0].studentId : '64-99124',
          studentType: 'Advising', currentSemester: 5, passwordHash: 'do-not-change',
        });
      } else if (collision === 'term') {
        await AcademicTerm.create({ ...advisingDraftQaTerm, createdBy: mona._id });
      } else {
        const report = await createFixtures();
        if (collision === 'termId') {
          await AcademicTerm.collection.updateOne({ _id: new mongoose.Types.ObjectId(report.term.id) }, { $set: { academicYear: '2032/2033' } });
        } else if (collision === 'instructor') {
          await Instructor.collection.updateOne({ email: 'qa.advising-draft@guc.edu.eg' }, { $set: { email: 'changed.qa-instructor@guc.edu.eg' } });
        } else if (collision === 'slot') {
          const offering = await CourseOffering.findOne({ termId: report.term.id }).lean();
          await Slot.collection.updateOne({ offeringId: offering._id }, { $set: { groupNumber: 2 } });
        } else if (collision === 'schedule') {
          await StudentSchedule.collection.updateOne({ termId: new mongoose.Types.ObjectId(report.term.id) }, { $set: { termId: originalTerm._id } });
        } else if (collision === 'record') {
          const student = await Student.findOne({ studentId: '99-73001' }).lean();
          await AcademicRecord.collection.updateOne({ studentId: student._id }, { $set: { courseId: new mongoose.Types.ObjectId() } });
        } else if (collision === 'offering') {
          const offering = await CourseOffering.findOne({ termId: report.term.id }).lean();
          // Move an owned identity to an unowned _id, retaining the unique course/term pair.
          await CourseOffering.collection.updateOne({ _id: offering._id }, { $set: { termId: originalTerm._id, courseId: courseByCode.get('DE 101')._id } });
          await CourseOffering.create({ ...offering, _id: new mongoose.Types.ObjectId() });
        } else {
          await Student.collection.updateOne({ studentId: '99-73001' }, { $set: collision === 'role' ? { role: 'admin' } : { email: 'changed-identity@student.guc.edu.eg', studentId: '99-73999' } });
        }
      }
      const before = await snapshot();
      await assert.rejects(createFixtures(), /collision|already exists/);
      assert.deepEqual(await snapshot(), before);
    }
  });

  await t.test('concurrent standalone reruns create one copy of each identity and leave the resulting database unchanged', async () => {
    const before = await snapshot();
    const reports = await Promise.all([createFixtures(), createFixtures()]);
    assert.equal(reports[0].term.id, reports[1].term.id);
    assertPreserved(before, await snapshot());
    assert.equal(await Student.countDocuments({ studentId: /^99-73/ }), 5);
    assert.equal(await StudentSchedule.countDocuments({ termId: reports[0].term.id }), 5);
    assert.equal(await CourseOffering.countDocuments({ termId: reports[0].term.id }), 13);
    const after = await snapshot();
    await Promise.all([createFixtures(), createFixtures()]);
    assert.deepEqual(await snapshot(), after);
  });

  await t.test('import never loads environment files, connects, queries or executes the fixture factory', async () => {
    const probe = `
      import assert from 'node:assert/strict';
      import dotenv from 'dotenv';
      import mongoose from 'mongoose';
      const environment = { ...process.env };
      let sideEffects = 0;
      const refuse = () => { sideEffects++; throw new Error('Fixture import must have no side effects'); };
      dotenv.config = refuse;
      dotenv.configDotenv = refuse;
      mongoose.connect = refuse;
      mongoose.createConnection = refuse;
      mongoose.Query.prototype.exec = refuse;
      for (const method of ['insertOne', 'insertMany', 'updateOne', 'bulkWrite', 'deleteMany']) {
        mongoose.Collection.prototype[method] = refuse;
      }
      const { createAdvisingDraftFixtures } = await import(${JSON.stringify(new URL('../test-support/advising-draft-fixtures.js', import.meta.url).href)});
      assert.equal(typeof createAdvisingDraftFixtures, 'function');
      assert.equal(sideEffects, 0);
      assert.deepEqual({ ...process.env }, environment);
      assert.equal(mongoose.connection.readyState, 0);
    `;
    const before = await snapshot();
    const result = await runNode(process.execPath, ['--input-type=module', '-e', probe], {
      cwd: fileURLToPath(new URL('..', import.meta.url)), timeout: 15000,
      env: { ...process.env, NODE_OPTIONS: '', DOTENV_CONFIG_PATH: '/dev/null' },
    });
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, '');
    assert.deepEqual(await snapshot(), before);
  });
});
