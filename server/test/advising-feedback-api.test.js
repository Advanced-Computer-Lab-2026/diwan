import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import AcademicTerm from '../models/academic-term.js';
import Admin from '../models/admin.js';
import AdvisingFeedback from '../models/advising-feedback.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';

const DAY = 86400000;

// Sprint 3: advising students rate the advising behind a processed schedule; Coordinators see averages
test('advising feedback API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('advising_feedback_test'));
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));
  const base = `http://127.0.0.1:${server.address().port}`;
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
  const rate = (actor, termId, rating, comment) => call('POST', '/api/advising-feedback/me', actor, { termId: String(termId), rating, ...(comment !== undefined && { comment }) });

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const rania = await Advisor.create({ fullName: 'Rania Fouad', email: 'rania@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const sherif = await Advisor.create({ fullName: 'Sherif Galal', email: 'sherif@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const dina = await Advisor.create({ fullName: 'Dina Mansour', email: 'dina@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const removed = await Advisor.create({ fullName: 'Heba Lotfy', email: 'heba@guc.edu.eg', passwordHash, inAdvisingSystem: false });
  const term = (season, academicYear, offsetDays) => AcademicTerm.create({
    season, academicYear, termStart: new Date(Date.now() + offsetDays * DAY), termEnd: new Date(Date.now() + (offsetDays + 100) * DAY),
    teachingStart: new Date(Date.now() + offsetDays * DAY), teachingEnd: new Date(Date.now() + (offsetDays + 90) * DAY),
    advisingDeadline: new Date(Date.now() + (offsetDays + 10) * DAY), swapDeadline: new Date(Date.now() + (offsetDays + 20) * DAY), createdBy: admin._id,
  });
  const winter = await term('Winter', '2026/2027', -30);
  const spring = await term('Spring', '2026/2027', 120);
  let next = 0;
  const makeStudent = async ({ advisor = rania, status = 'Processed', termDoc = winter, ...extra } = {}) => {
    next += 1;
    const student = await Student.create({
      fullName: `Student ${next}`, email: `student${next}@student.guc.edu.eg`, passwordHash, studentId: `64-${10000 + next}`,
      studentType: 'Advising', major: 'CS', currentSemester: 5, advisingReasons: ['failedCourses'], advisorId: advisor?._id ?? null, ...extra,
    });
    if (status) await StudentSchedule.create({ studentId: student._id, termId: termDoc._id, slotIds: [], status });
    return student;
  };
  const setStatus = (student, termDoc, status) => StudentSchedule.updateOne({ studentId: student._id, termId: termDoc._id }, { $set: { status } });

  await t.test('logged-out users and the wrong roles are refused', async () => {
    const normal = await makeStudent({ studentType: 'Normal', advisingReasons: [], advisor: null });
    const student = await makeStudent();
    assert.equal((await call('GET', '/api/advising-feedback/me', null)).status, 401);
    for (const actor of [admin, coordinator, rania]) assert.equal((await call('GET', '/api/advising-feedback/me', actor)).status, 403);
    assert.equal((await call('GET', '/api/advising-feedback/me', normal)).status, 403);
    assert.equal((await rate(normal, winter._id, 5)).status, 403);
    for (const actor of [admin, rania, student]) {
      assert.equal((await call('GET', '/api/advising-feedback', actor)).status, 403);
      assert.equal((await call('GET', `/api/advising-feedback/advisors/${rania._id}`, actor)).status, 403);
    }
    for (const actor of [admin, coordinator, student, removed]) assert.equal((await call('GET', '/api/advising-feedback/received', actor)).status, 403);
  });

  await t.test('a student rates a processed term, and the assigned advisor is stored with it', async () => {
    const student = await makeStudent();
    const before = await call('GET', '/api/advising-feedback/me', student);
    assert.equal(before.status, 200);
    assert.equal(before.body.items.length, 1);
    assert.deepEqual(before.body.items[0], {
      term: { id: String(winter._id), season: 'Winter', academicYear: '2026/2027' }, scheduleStatus: 'Processed', canRate: true, blocker: null,
      advisor: { id: String(rania._id), fullName: 'Rania Fouad', email: 'rania@guc.edu.eg', inAdvisingSystem: true }, feedback: null,
    });
    const created = await rate(student, winter._id, 4, '  Clear and quick.  ');
    assert.equal(created.status, 201);
    assert.equal(created.body.feedback.rating, 4);
    assert.equal(created.body.feedback.comment, 'Clear and quick.');
    const stored = await AdvisingFeedback.findOne({ studentId: student._id }).lean();
    assert.equal(String(stored.advisorId), String(rania._id));
    const after = await call('GET', '/api/advising-feedback/me', student);
    assert.equal(after.body.items[0].feedback.id, created.body.feedback.id);
  });

  await t.test('ratings are 1 to 5 whole stars with an optional short comment', async () => {
    const student = await makeStudent();
    for (const rating of [0, 6, 3.5, 'five']) assert.equal((await rate(student, winter._id, rating)).status, 400, String(rating));
    assert.equal((await rate(student, winter._id, 3, 'x'.repeat(501))).status, 400);
    assert.equal((await call('POST', '/api/advising-feedback/me', student, { rating: 3 })).status, 400);
    assert.equal((await rate(student, winter._id, 3)).status, 201);
  });

  await t.test('only a processed schedule with an assigned advisor can be rated', async () => {
    const reviewing = await makeStudent({ status: 'Ready for Student Review' });
    const reviewingRate = await rate(reviewing, winter._id, 5);
    assert.equal(reviewingRate.status, 409);
    assert.equal(reviewingRate.body.message, 'You can rate the advising once your schedule is processed.');
    assert.deepEqual((await call('GET', '/api/advising-feedback/me', reviewing)).body.items, []);
    const noSchedule = await makeStudent({ status: null });
    assert.equal((await rate(noSchedule, winter._id, 5)).status, 409);
    const noAdvisor = await makeStudent({ advisor: null });
    const unassigned = await rate(noAdvisor, winter._id, 5);
    assert.equal(unassigned.status, 409);
    assert.match(unassigned.body.message, /no assigned advisor/);
    assert.equal((await call('GET', '/api/advising-feedback/me', noAdvisor)).body.items[0].canRate, false);
    assert.equal((await rate(noAdvisor, new mongoose.Types.ObjectId(), 5)).status, 404);
    assert.equal(await AdvisingFeedback.countDocuments({ studentId: { $in: [reviewing._id, noSchedule._id, noAdvisor._id] } }), 0);
  });

  await t.test('one rating per term: a second one is refused, even when sent at the same time', async () => {
    const student = await makeStudent();
    const results = await Promise.all([rate(student, winter._id, 5), rate(student, winter._id, 2)]);
    assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
    assert.equal(await AdvisingFeedback.countDocuments({ studentId: student._id }), 1);
    const again = await rate(student, winter._id, 1);
    assert.equal(again.status, 409);
    assert.equal(again.body.message, 'You already rated the advising for this term. Update your rating instead.');
  });

  await t.test('each processed term is rated separately, newest term first', async () => {
    const student = await makeStudent();
    await StudentSchedule.create({ studentId: student._id, termId: spring._id, slotIds: [], status: 'Processed' });
    const { body } = await call('GET', '/api/advising-feedback/me', student);
    assert.deepEqual(body.items.map((item) => item.term.season), ['Spring', 'Winter']);
    assert.equal((await rate(student, spring._id, 5)).status, 201);
    assert.equal((await rate(student, winter._id, 3)).status, 201);
  });

  await t.test('a student edits their own rating, and a reassignment never moves it', async () => {
    const student = await makeStudent();
    const other = await makeStudent();
    const { body } = await rate(student, winter._id, 2, 'Slow replies.');
    const path = `/api/advising-feedback/me/${body.feedback.id}`;
    assert.equal((await call('PATCH', path, other, { rating: 5 })).status, 404);
    assert.equal((await call('PATCH', path, student, {})).status, 400);
    await Student.updateOne({ _id: student._id }, { $set: { advisorId: sherif._id } });
    const edited = await call('PATCH', path, student, { rating: 4, comment: 'Better after the first week.' });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.feedback.rating, 4);
    assert.equal(edited.body.feedback.term.season, 'Winter');
    const stored = await AdvisingFeedback.findById(body.feedback.id).lean();
    assert.equal(String(stored.advisorId), String(rania._id));
    // The page shows the advisor the rating counts toward, not the new one
    const mine = await call('GET', '/api/advising-feedback/me', student);
    assert.equal(mine.body.items[0].advisor.fullName, 'Rania Fouad');
    assert.equal(mine.body.advisor.fullName, 'Sherif Galal');
    // Losing the advisor later does not block editing an existing rating
    await Student.updateOne({ _id: student._id }, { $set: { advisorId: null } });
    assert.equal((await call('PATCH', path, student, { rating: 5 })).status, 200);
  });

  await t.test('a reopened schedule keeps its rating but pauses edits until it is processed again', async () => {
    const student = await makeStudent();
    const { body } = await rate(student, winter._id, 3);
    await setStatus(student, winter, 'Draft');
    const mine = await call('GET', '/api/advising-feedback/me', student);
    assert.equal(mine.body.items.length, 1);
    assert.equal(mine.body.items[0].canRate, false);
    assert.match(mine.body.items[0].blocker, /reopened/);
    assert.equal(mine.body.items[0].feedback.rating, 3);
    const paused = await call('PATCH', `/api/advising-feedback/me/${body.feedback.id}`, student, { rating: 1 });
    assert.equal(paused.status, 409);
    assert.equal((await AdvisingFeedback.findById(body.feedback.id).lean()).rating, 3);
    await setStatus(student, winter, 'Processed');
    assert.equal((await call('PATCH', `/api/advising-feedback/me/${body.feedback.id}`, student, { rating: 1 })).status, 200);
  });

  await t.test('the Coordinator sees every advisor\'s average and count, anonymously', async () => {
    await AdvisingFeedback.deleteMany({});
    for (const [advisor, rating, termDoc] of [[dina, 5, winter], [dina, 4, winter], [dina, 4, spring], [removed, 2, winter]]) {
      const student = await makeStudent({ advisor, termDoc });
      await AdvisingFeedback.create({ studentId: student._id, termId: termDoc._id, advisorId: advisor._id, rating, comment: `Rated ${rating}` });
    }
    const { status, body } = await call('GET', '/api/advising-feedback', coordinator);
    assert.equal(status, 200);
    assert.deepEqual(body.items.map((row) => [row.advisor.fullName, row.average, row.count]), [
      ['Dina Mansour', 4.3, 3], ['Heba Lotfy', 2, 1], ['Rania Fouad', null, 0], ['Sherif Galal', null, 0],
    ]);
    assert.equal(body.items[1].advisor.inAdvisingSystem, false);
    assert.equal(body.total, 4);
    assert.deepEqual(body.filterOptions.terms.map((item) => item.season), ['Spring', 'Winter']);
    const winterOnly = await call('GET', `/api/advising-feedback?term=${winter._id}`, coordinator);
    assert.deepEqual(winterOnly.body.items.find((row) => row.advisor.fullName === 'Dina Mansour').average, 4.5);

    const detail = await call('GET', `/api/advising-feedback/advisors/${dina._id}`, coordinator);
    assert.equal(detail.status, 200);
    assert.deepEqual(detail.body.summary.average, 4.3);
    assert.equal(detail.body.items.length, 3);
    assert.deepEqual(Object.keys(detail.body.items[0]).sort(), ['comment', 'createdAt', 'id', 'rating', 'term', 'updatedAt']);
    assert.equal(JSON.stringify(detail.body).includes('64-1'), false);
    assert.equal((await call('GET', `/api/advising-feedback/advisors/${dina._id}?term=${spring._id}`, coordinator)).body.items.length, 1);
    assert.equal((await call('GET', `/api/advising-feedback/advisors/${new mongoose.Types.ObjectId()}`, coordinator)).status, 404);
    assert.equal((await call('GET', '/api/advising-feedback/advisors/nope', coordinator)).status, 400);
    assert.equal((await call('GET', '/api/advising-feedback?term=nope', coordinator)).status, 400);
  });

  await t.test('an advisor sees their own feedback only from three ratings', async () => {
    const hidden = await call('GET', '/api/advising-feedback/received', rania);
    assert.equal(hidden.status, 200);
    assert.deepEqual(hidden.body, { minimumRatings: 3, visible: false, summary: { average: null, count: 0, latestAt: null }, items: [] });
    for (const rating of [5, 4]) {
      const student = await makeStudent({ advisor: rania });
      await AdvisingFeedback.create({ studentId: student._id, termId: winter._id, advisorId: rania._id, rating, comment: 'Helpful.' });
    }
    const two = await call('GET', '/api/advising-feedback/received', rania);
    assert.equal(two.body.visible, false);
    assert.equal(two.body.summary.count, 2);
    assert.equal(two.body.summary.average, null);
    assert.deepEqual(two.body.items, []);
    const third = await makeStudent({ advisor: rania });
    await AdvisingFeedback.create({ studentId: third._id, termId: winter._id, advisorId: rania._id, rating: 3 });
    const shown = await call('GET', '/api/advising-feedback/received', rania);
    assert.equal(shown.body.visible, true);
    assert.equal(shown.body.summary.average, 4);
    assert.equal(shown.body.items.length, 3);
    assert.equal(JSON.stringify(shown.body).includes(third.studentId), false);
    // Only their own ratings
    assert.equal((await call('GET', '/api/advising-feedback/received', dina)).body.items.every((item) => item.comment.startsWith('Rated')), true);
  });

  await t.test('ratings in two terms from one student count once toward the three-student disclosure threshold', async () => {
    const advisor = await Advisor.create({
      fullName: 'Salma Amin', email: 'salma.amin@guc.edu.eg', passwordHash, inAdvisingSystem: true,
    });
    const first = await makeStudent({ advisor });
    const second = await makeStudent({ advisor });
    await StudentSchedule.create({ studentId: first._id, termId: spring._id, status: 'Processed' });
    assert.equal((await rate(first, winter._id, 3, 'Winter feedback')).status, 201);
    assert.equal((await rate(first, spring._id, 4, 'Spring feedback')).status, 201);
    assert.equal((await rate(second, winter._id, 5)).status, 201);

    const coordinatorView = await call('GET', `/api/advising-feedback/advisors/${advisor._id}`, coordinator);
    assert.equal(coordinatorView.body.summary.count, 3);
    assert.equal(coordinatorView.body.summary.average, 4);
    const received = await call('GET', '/api/advising-feedback/received', advisor);
    assert.equal(received.status, 200);
    assert.equal(received.body.visible, false);
    assert.equal(received.body.summary.count, 2);
    assert.equal(received.body.summary.average, null);
    assert.deepEqual(received.body.items, []);

    const third = await makeStudent({ advisor, termDoc: spring });
    assert.equal((await rate(third, spring._id, 4)).status, 201);
    const unlocked = await call('GET', '/api/advising-feedback/received', advisor);
    assert.equal(unlocked.body.visible, true);
    assert.equal(unlocked.body.summary.count, 4);
    assert.equal(unlocked.body.items.length, 4);
  });
});
