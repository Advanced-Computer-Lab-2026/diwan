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
import Notification from '../models/notification.js';
import Student from '../models/student.js';

// Req 103-107: an Advisor creates, saves, updates, deletes and submits a graduation plan.
// Req 110-114: Coordinators view, filter, search and decide; the student sees the accepted plan.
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

  // Req 110-114: viewing, filtering, searching and deciding submitted plans
  const laila = await Advisor.create({ fullName: 'Laila Hassan', email: 'laila.hassan@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const submittedPlan = async (actor = laila) => {
    const student = await makeStudent({ advisorId: actor._id });
    const { body } = await create(student, validEntries(), actor);
    return { student, plan: (await submit(body.plan, actor)).body.plan };
  };
  const list = (query, actor = coordinator) => call('GET', `/api/graduation-plans?${new URLSearchParams(query)}`, actor);
  const decide = (plan, decision, responseNote = 'Checked against the curriculum.') =>
    call('PATCH', `/api/graduation-plans/${plan.id}/decision`, coordinator, { decision, responseNote });

  await t.test('coordinators see submitted plans only; advisors see their own plans (req 110)', async () => {
    const { plan } = await submittedPlan();
    const draftStudent = await makeStudent({ advisorId: laila._id });
    const draft = (await create(draftStudent, [], laila)).body.plan;

    const coordinatorList = await list({ advisor: String(laila._id) });
    assert.equal(coordinatorList.status, 200);
    assert.deepEqual(coordinatorList.body.items.map(({ id }) => id), [plan.id]);
    assert.ok(coordinatorList.body.filterOptions.advisor.some(({ label }) => label === 'Laila Hassan'));
    assert.equal((await call('GET', `/api/graduation-plans/${draft.id}`, coordinator)).status, 404);
    assert.equal((await call('GET', `/api/graduation-plans/${plan.id}`, coordinator)).status, 200);

    const own = await list({}, laila);
    assert.deepEqual(own.body.items.map(({ id }) => id).sort(), [plan.id, draft.id].sort());
    assert.ok(!(await list({}, advisor)).body.items.some(({ id }) => id === plan.id));
    assert.equal((await call('GET', `/api/graduation-plans/${plan.id}`, advisor)).status, 403);
    assert.equal((await list({}, admin)).status, 403);
    assert.equal((await list({}, draftStudent)).status, 403);
  });

  await t.test('filters by status, advisor and submission date (req 111)', async () => {
    const { plan } = await submittedPlan();
    const byStatus = await list({ advisor: String(laila._id), status: 'Submitted' });
    assert.ok(byStatus.body.items.some(({ id }) => id === plan.id));
    assert.equal((await list({ advisor: String(laila._id), status: 'Accepted' })).body.items.some(({ id }) => id === plan.id), false);
    assert.equal((await list({ status: 'Draft' })).body.total, 0);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
    assert.ok((await list({ advisor: String(laila._id), from: today, to: today })).body.items.some(({ id }) => id === plan.id));
    assert.equal((await list({ from: '2020-01-01', to: '2020-01-31' })).body.total, 0);
    assert.equal((await list({ from: today, to: '2020-01-01' })).status, 400);
  });

  await t.test('searches by student ID or the advisor name or email (req 112)', async () => {
    const { student, plan } = await submittedPlan();
    for (const q of [student.studentId, 'laila', 'LAILA.HASSAN@guc']) {
      assert.ok((await list({ q })).body.items.some(({ id }) => id === plan.id), q);
    }
    assert.equal((await list({ q: 'nobody-matches' })).body.total, 0);
    assert.equal((await list({ q: '.*' })).body.total, 0);
  });

  await t.test('acceptance shows the plan to the student (reqs 113-114)', async () => {
    const { student, plan } = await submittedPlan();
    assert.equal((await call('GET', '/api/graduation-plans/me', student)).status, 404);
    assert.equal((await call('PATCH', `/api/graduation-plans/${plan.id}/decision`, laila, { decision: 'Accepted', responseNote: 'x' })).status, 403);
    assert.equal((await decide(plan, 'Accepted', '')).status, 400);

    const accepted = await decide(plan, 'Accepted');
    assert.equal(accepted.status, 200);
    assert.equal(accepted.body.plan.status, 'Accepted');
    assert.equal(accepted.body.plan.decidedBy, 'Coordinator');
    const mine = await call('GET', '/api/graduation-plans/me', student);
    assert.equal(mine.status, 200);
    assert.equal(mine.body.plan.entries.length, 3);
    assert.ok(await Notification.exists({ userId: student._id, message: /^Your graduation plan was accepted\./, link: '/my-graduation-plan' }));
    assert.ok(await Notification.exists({ userId: laila._id, message: /graduation plan for .* was accepted/ }));
    assert.equal((await decide(plan, 'Rejected')).status, 409);
  });

  await t.test('rejection returns the plan to its advisor as a private draft (req 113)', async () => {
    const { student, plan } = await submittedPlan();
    const rejected = await decide(plan, 'Rejected', 'Move CSEN 603 to Summer.');
    assert.equal(rejected.body.plan.status, 'Draft');
    assert.equal(rejected.body.plan.responseNote, 'Move CSEN 603 to Summer.');
    assert.deepEqual(rejected.body.plan.history.map(({ action }) => action), ['Submitted', 'Rejected']);
    assert.equal((await call('GET', `/api/graduation-plans/${plan.id}`, coordinator)).status, 404);
    assert.equal((await call('GET', '/api/graduation-plans/me', student)).status, 404);
    // Req 117: the student only hears that it is being revised; the advisor gets the coordinator's note
    assert.ok(await Notification.exists({ userId: student._id, message: /returned to your advisor for changes/, link: null }));
    assert.ok(await Notification.exists({ userId: laila._id, message: /returned to you for changes.*Move CSEN 603 to Summer\./ }));
    // Req 120: submitting asks every coordinator to decide it
    assert.ok(await Notification.exists({ userId: coordinator._id, message: /submitted a graduation plan for/, link: `/graduation-plans/${plan.id}` }));
    // The advisor corrects and resubmits it
    assert.equal((await update(plan, validEntries(), laila)).status, 200);
    assert.equal((await submit(plan, laila)).status, 200);
  });

  await t.test('normal students have no graduation plan', async () => {
    const normal = await makeStudent({ studentType: 'Normal', advisorId: null });
    assert.equal((await call('GET', '/api/graduation-plans/me', normal)).status, 403);
  });

  await t.test('two decisions at once: only one succeeds', async () => {
    const { plan } = await submittedPlan();
    const [one, two] = await Promise.all([decide(plan, 'Accepted'), decide(plan, 'Rejected')]);
    assert.deepEqual([one.status, two.status].sort(), [200, 409]);
  });

  await t.test('submission dates are Cairo calendar days (req 111)', async () => {
    const { plan } = await submittedPlan();
    // 00:30 on 15 January in Cairo (UTC+2) is still 14 January in UTC
    await GraduationPlan.updateOne({ _id: plan.id }, { $set: { submittedAt: new Date('2026-01-14T22:30:00Z') } });
    const onDay = (day) => list({ advisor: String(laila._id), from: day, to: day });
    assert.ok((await onDay('2026-01-15')).body.items.some(({ id }) => id === plan.id));
    assert.equal((await onDay('2026-01-14')).body.items.some(({ id }) => id === plan.id), false);
  });

  await t.test('after reassignment the new advisor takes the plan over (reqs 14, 104-107)', async () => {
    const student = await makeStudent();
    const draft = (await create(student, [entry(first, winter)])).body.plan;
    await Student.updateOne({ _id: student._id }, { $set: { advisorId: otherAdvisor._id } });

    // The old advisor can no longer see or change the draft
    assert.equal((await call('GET', `/api/graduation-plans/${draft.id}`, advisor)).status, 404);
    assert.equal((await update(draft, validEntries())).status, 404);
    assert.equal((await call('DELETE', `/api/graduation-plans/${draft.id}`, advisor)).status, 404);
    assert.equal((await list({ q: student.studentId }, advisor)).body.total, 0);

    // The new advisor sees it, finishes it and submits it as their own
    const options = await call('GET', `/api/graduation-plans/options/${student.studentId}`, otherAdvisor);
    assert.equal(options.body.options.plan.id, draft.id);
    assert.deepEqual((await list({ q: student.studentId }, otherAdvisor)).body.items.map(({ id }) => id), [draft.id]);
    const updated = await update(draft, validEntries(), otherAdvisor);
    assert.equal(updated.status, 200);
    assert.equal(updated.body.plan.advisor.fullName, 'Omar Said');
    assert.equal((await submit(draft, otherAdvisor)).status, 200);

    // Moved back: the old advisor reads the submitted plan of their student again, but cannot change it
    await Student.updateOne({ _id: student._id }, { $set: { advisorId: advisor._id } });
    assert.equal((await call('GET', `/api/graduation-plans/${draft.id}`, advisor)).status, 200);
    await Student.updateOne({ _id: student._id }, { $set: { advisorId: laila._id } });
    assert.equal((await call('GET', `/api/graduation-plans/${draft.id}`, otherAdvisor)).status, 200);
    assert.equal((await submit(draft, otherAdvisor)).status, 403);
  });

  await t.test('an out-of-date draft is explained in plain words and fixed by saving (req 103)', async () => {
    const student = await makeStudent();
    const draft = (await create(student, [entry(first, winter), entry(big, winter)])).body.plan;
    // The student passes CSEN 601, so it is no longer a remaining course
    await AcademicRecord.create({ studentId: student._id, courseId: first._id, academicYear: '2026/2027', season: 'Winter', result: 'passed', grade: '1.7' });

    const { body } = await call('GET', `/api/graduation-plans/options/${student.studentId}`, advisor);
    assert.ok(body.options.issues.some(({ message }) => message === 'CSEN 601 is no longer a remaining course. Save the draft to remove it from the plan.'));
    const refused = await submit(draft);
    assert.equal(refused.status, 400);
    assert.doesNotMatch(refused.body.message, /[0-9a-f]{24}/);

    // Saving without the stale course fixes it
    assert.equal((await update(draft, [entry(big, winter), entry(second, spring)])).status, 200);
    assert.equal((await submit(draft)).status, 200);
  });
});
