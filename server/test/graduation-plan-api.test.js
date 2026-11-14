import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Course from '../models/course.js';
import ExitExamRequest from '../models/exit-exam-request.js';
import ExtraHoursRequest from '../models/extra-hours-request.js';
import GraduationPlan from '../models/graduation-plan.js';
import Student from '../models/student.js';

// Req 103-107: an Advisor creates, saves, updates, deletes and submits a graduation plan
test('graduation plan API', async (t) => {
  // 1. Start the app on a throwaway in-memory database
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('graduation_plan_test'));
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));
  const base = `http://127.0.0.1:${server.address().port}`;

  // Calls the API as a given user (a signed login cookie), like the browser does
  const call = async (method, path, actor, body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(actor && { Cookie: `token=${jwt.sign({ id: String(actor._id) }, process.env.JWT_SECRET)}` }),
        ...(body && { 'Content-Type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  };

  // 2. Sample data: users, terms, courses
  await GraduationPlan.init();
  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({ fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const otherAdvisor = await Advisor.create({ fullName: 'Omar Said', email: 'omar.said@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const removedAdvisor = await Advisor.create({ fullName: 'Removed', email: 'removed@guc.edu.eg', passwordHash, inAdvisingSystem: false });

  const day = 86400000;
  const makeTerm = (season, academicYear, startsInDays) => AcademicTerm.create({
    season, academicYear,
    termStart: new Date(Date.now() + startsInDays * day), termEnd: new Date(Date.now() + (startsInDays + 100) * day),
    teachingStart: new Date(Date.now() + startsInDays * day), teachingEnd: new Date(Date.now() + (startsInDays + 90) * day),
    advisingDeadline: new Date(Date.now() + (startsInDays - 5) * day), swapDeadline: new Date(Date.now() + (startsInDays + 10) * day),
    createdBy: admin._id,
  });
  const currentWinter = await makeTerm('Winter', '2026/2027', -30); // already started: not a "next" term
  const winter = await makeTerm('Winter', '2027/2028', 60);
  const spring = await makeTerm('Spring', '2027/2028', 180);
  await makeTerm('Summer', '2027/2028', 300);

  const makeCourse = (code, offeringSeasons, creditHours = 4, prerequisites = []) => Course.create({
    code, name: `Course ${code}`, creditHours, type: 'core', studyPlan: [{ major: 'CS', semester: 8 }], offeringSeasons, prerequisites, createdBy: admin._id,
  });
  const passed = await makeCourse('CSEN 600', ['Winter']);
  const first = await makeCourse('CSEN 601', ['Winter']);
  const second = await makeCourse('CSEN 602', ['Spring'], 4, [first._id]);
  const big = await makeCourse('CSEN 603', ['Winter', 'Summer'], 16);

  let n = 0;
  const makeStudent = async (extra = {}) => {
    n += 1;
    const student = await Student.create({
      fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`, passwordHash,
      studentId: `58-${20000 + n}`, studentType: 'Advising', major: 'CS', currentSemester: 7, gpa: 2, advisorId: advisor._id, ...extra,
    });
    await AcademicRecord.create({ studentId: student._id, courseId: passed._id, academicYear: '2024/2025', season: 'Winter', result: 'passed', grade: '2.0' });
    return student;
  };
  const entry = (course, term) => ({ courseId: String(course._id), termId: String(term._id) });
  // A valid, complete plan: CSEN 601 before its follower CSEN 602, 20 hours in Winter
  const validEntries = () => [entry(first, winter), entry(big, winter), entry(second, spring)];
  const create = (student, entries = [], actor = advisor) => call('POST', '/api/graduation-plans', actor, { studentId: student.studentId, entries });
  const update = (plan, entries, actor = advisor) => call('PATCH', `/api/graduation-plans/${plan.id}`, actor, { entries });
  const submit = (plan, actor = advisor) => call('PATCH', `/api/graduation-plans/${plan.id}/submit`, actor);

  // 3. The checks
  await t.test('only the assigned advisor in the advising system can plan', async () => {
    const student = await makeStudent();
    assert.equal((await call('GET', `/api/graduation-plans/options/${student.studentId}`)).status, 401);
    assert.equal((await call('GET', `/api/graduation-plans/options/${student.studentId}`, coordinator)).status, 403);
    assert.equal((await create(student, [], student)).status, 403);
    assert.equal((await create(student, [], otherAdvisor)).status, 403);
    const removedOwn = await makeStudent({ advisorId: removedAdvisor._id });
    assert.equal((await create(removedOwn, [], removedAdvisor)).status, 403);
    assert.equal((await create({ studentId: '58-99999' })).status, 404);
  });

  await t.test('the planner shows remaining courses, the next three terms and their limits', async () => {
    const student = await makeStudent();
    const { status, body } = await call('GET', `/api/graduation-plans/options/${student.studentId}`, advisor);
    assert.equal(status, 200);
    assert.deepEqual(body.options.remaining.map(({ code }) => code), ['CSEN 601', 'CSEN 602', 'CSEN 603']);
    assert.deepEqual(body.options.terms.map(({ season }) => season), ['Winter', 'Spring', 'Summer']);
    assert.ok(!body.options.terms.some(({ id }) => id === String(currentWinter._id)));
    assert.ok(body.options.terms.every(({ creditHourLimit }) => creditHourLimit === 28));
    assert.equal(body.options.plan, null);
  });

  await t.test('an unfinished plan is saved as a private draft (req 106)', async () => {
    const student = await makeStudent();
    const created = await create(student, [entry(first, winter)]);
    assert.equal(created.status, 201);
    assert.equal(created.body.plan.status, 'Draft');
    assert.equal(created.body.plan.entries[0].course.code, 'CSEN 601');
    assert.equal((await create(student)).status, 409);
    // Another Advisor cannot touch it
    assert.equal((await update(created.body.plan, [], otherAdvisor)).status, 404);
    assert.equal((await submit(created.body.plan, otherAdvisor)).status, 404);
  });

  await t.test('entries must be remaining courses in the next terms, each once', async () => {
    const student = await makeStudent();
    assert.equal((await create(student, [entry(passed, winter)])).status, 400);
    assert.equal((await create(student, [entry(first, currentWinter)])).status, 400);
    assert.equal((await create(student, [entry(first, winter), entry(first, spring)])).status, 400);
  });

  await t.test('the creating advisor updates a draft (req 104)', async () => {
    const student = await makeStudent();
    const { body } = await create(student);
    const updated = await update(body.plan, validEntries());
    assert.equal(updated.status, 200);
    assert.equal(updated.body.plan.entries.length, 3);
  });

  await t.test('submission needs every course placed, in season, after its prerequisites (req 107)', async () => {
    const student = await makeStudent();
    const { body } = await create(student, [entry(first, winter)]);
    const incomplete = await submit(body.plan);
    assert.equal(incomplete.status, 409);
    assert.match(incomplete.body.message, /not assigned/);

    await update(body.plan, [entry(first, winter), entry(big, winter), entry(second, winter)]);
    const outOfSeason = await submit(body.plan);
    assert.equal(outOfSeason.status, 409);
    assert.ok(outOfSeason.body.details.some(({ message }) => /not offered in Winter/.test(message)));

    await update(body.plan, [entry(big, winter), entry(second, spring)]);
    const noPrerequisite = await submit(body.plan);
    assert.ok(noPrerequisite.body.details.some(({ message }) => /needs CSEN 601 in an earlier term/.test(message)));

    await update(body.plan, validEntries());
    const submitted = await submit(body.plan);
    assert.equal(submitted.status, 200);
    assert.equal(submitted.body.plan.status, 'Submitted');
    assert.ok(submitted.body.plan.submittedAt);
  });

  await t.test('a submitted plan cannot be updated, deleted or submitted again (reqs 104-105)', async () => {
    const student = await makeStudent();
    const { body } = await create(student, validEntries());
    assert.equal((await submit(body.plan)).status, 200);
    assert.equal((await update(body.plan, [])).status, 409);
    assert.equal((await call('DELETE', `/api/graduation-plans/${body.plan.id}`, advisor)).status, 409);
    assert.equal((await submit(body.plan)).status, 409);
  });

  await t.test('the creating advisor deletes a draft (req 105)', async () => {
    const student = await makeStudent();
    const { body } = await create(student);
    assert.equal((await call('DELETE', `/api/graduation-plans/${body.plan.id}`, otherAdvisor)).status, 404);
    assert.equal((await call('DELETE', `/api/graduation-plans/${body.plan.id}`, advisor)).status, 200);
    assert.equal((await call('DELETE', `/api/graduation-plans/${body.plan.id}`, advisor)).status, 404);
  });

  await t.test('each term stays within the allowance, plus active extra hours (req 103)', async () => {
    // Semester 8 on probation: ceil(24 * 0.75) = 18, but Winter has 20
    const student = await makeStudent({ currentSemester: 8, gpa: 4 });
    const { body } = await create(student, validEntries());
    const over = await submit(body.plan);
    assert.equal(over.status, 409);
    assert.match(over.body.message, /20 credit hours, over the limit of 18/);

    const extra = { studentId: student._id, termId: winter._id, requestedBy: advisor._id, status: 'Approved', courses: [{ courseId: first._id, creditHours: 2, isRepeated: false, pricePerHour: 800 }] };
    // Approved but not yet paid or deferred: the hours are not active
    await ExtraHoursRequest.create({ ...extra, settlementStatus: 'Awaiting Payment Choice' });
    assert.equal((await submit(body.plan)).status, 409);
    await ExtraHoursRequest.create({ ...extra, settlementStatus: 'Paid' });
    assert.equal((await submit(body.plan)).status, 200);
  });

  await t.test('an approved exit exam replaces its one failed course (req 107)', async () => {
    const student = await makeStudent();
    await AcademicRecord.create({ studentId: student._id, courseId: first._id, academicYear: '2025/2026', season: 'Winter', result: 'failed', grade: '5.0' });
    const { body } = await create(student, [entry(big, winter), entry(second, spring)]);
    assert.equal((await submit(body.plan)).status, 409);
    await ExitExamRequest.create({ studentId: student._id, courseId: first._id, requestedBy: advisor._id, reason: 'Not offered before graduation.', status: 'Approved' });
    assert.equal((await submit(body.plan)).status, 200);
  });

  await t.test('two submissions at once: only one succeeds', async () => {
    const student = await makeStudent();
    const { body } = await create(student, validEntries());
    const [one, two] = await Promise.all([submit(body.plan), submit(body.plan)]);
    assert.deepEqual([one.status, two.status].sort(), [200, 409]);
  });
});
