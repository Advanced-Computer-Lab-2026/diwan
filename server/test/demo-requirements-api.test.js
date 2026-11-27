import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { findSessionClash } from '../utils/slot-clash.js';
import { getEligibleCourses } from '../utils/eligible-courses.js';
import { latestCourseRecords } from '../utils/mandatory-courses.js';
import { WORKFLOW_STATUSES } from '../services/student-workflow.js';

const docs = new URL('../../docs/', import.meta.url);
const run = promisify(execFile);

test('the demo guide covers each functional requirement once', async () => {
  const ids = async (file) => [...(await readFile(new URL(file, docs), 'utf8')).matchAll(/^\|\s*(\d+)\s*\|/gm)]
    .map(([, id]) => Number(id));
  assert.deepEqual(await ids('demo-requirements.md'), await ids('functional_requirements.md'));
});

test('functional requirement scenarios run from a fresh demo', { timeout: 180000 }, async (t) => {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  Object.assign(process.env, {
    MONGODB_URI: mongo.getUri('demo_requirements'), JWT_SECRET: 'demo-requirements-test', SEED_PASSWORD: 'Seed-test-1',
    DOTENV_CONFIG_PATH: '/dev/null', NODE_ENV: 'test', SMTP_HOST: '', STRIPE_SECRET_KEY: '',
  });
  await run(process.execPath, ['seed/seed.js'], { cwd: new URL('..', import.meta.url), env: process.env });
  await mongoose.connect(process.env.MONGODB_URI);
  const { default: app } = await import('../app.js');
  const server = app.listen(0);
  t.after(() => server.close());
  await once(server, 'listening');
  t.mock.method(console, 'log', () => {});
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const cookieByEmail = new Map();
  const coordinator = 'tarek.hosny@guc.edu.eg';
  const advisor = 'rania.fouad@guc.edu.eg';
  const admin = 'mona.abdelrahman@guc.edu.eg';
  const call = async (email, path, method = 'GET', body, expected = 200) => {
    if (!cookieByEmail.has(email)) {
      const response = await fetch(base + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: process.env.SEED_PASSWORD }) });
      assert.equal(response.status, 200, email);
      cookieByEmail.set(email, response.headers.get('set-cookie').split(';')[0]);
    }
    const csv = typeof body === 'string';
    const response = await fetch(base + path, { method, headers: {
      Cookie: cookieByEmail.get(email), 'Content-Type': csv ? 'text/csv' : 'application/json',
    }, body: csv ? body : JSON.stringify(body) });
    const result = await response.json();
    if (expected !== null) assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(result)}`);
    return { status: response.status, ...result };
  };
  const terms = await mongoose.model('AcademicTerm').find().sort({ termStart: 1 }).lean();
  const spring = terms.filter((term) => term.season === 'Spring').at(-1);
  const termId = String(spring._id);

  await t.test('every requested and scheduled course is academically eligible in its own term', async () => {
    const [catalogue, offerings, students, records, requests, schedules] = await Promise.all(
      ['Course', 'CourseOffering', 'Student', 'AcademicRecord', 'ExtraHoursRequest', 'StudentSchedule']
        .map((name) => mongoose.model(name).find().lean()),
    );
    for (const code of ['MATH 301', 'CSEN 401', 'CSEN 403', 'DMET 601']) {
      const course = catalogue.find((row) => row.code === code);
      assert.deepEqual(course.studyPlan.map(({ major }) => major).sort(), ['CS', 'DMET'], code);
      assert.ok(offerings.some((row) => row.courseId.equals(course._id)), code);
    }
    const eligibleFor = (student, term, latest) => {
      // Until the shared resolver accepts earlier cohorts and retakes directly, check each actual
      // catalogue cohort through the student's semester. Only the latest passes satisfy prerequisites.
      const passed = latest.filter((row) => row.result === 'passed');
      const eligible = new Set();
      for (let semester = 1; semester <= student.currentSemester; semester += 1) {
        const result = getEligibleCourses({ student: { ...student, currentSemester: semester }, term,
          courses: catalogue, offerings, records: passed });
        for (const course of result.courses) eligible.add(course.id);
      }
      return eligible;
    };
    for (const row of [...requests, ...schedules]) {
      const student = students.find((item) => item._id.equals(row.studentId));
      const term = terms.find((item) => item._id.equals(row.termId));
      const latest = latestCourseRecords(records.filter((item) => item.studentId.equals(student._id)));
      const eligible = eligibleFor(student, term, latest);
      const courseIds = row.courses ? row.courses.map((line) => line.courseId) : row.courseIds;
      for (const id of courseIds) {
        const course = catalogue.find((item) => item._id.equals(id));
        const label = `${student.studentId} / ${term.season} ${term.academicYear} / ${course.code} / ${row._id}`;
        assert.ok(eligible.has(String(id)), label);
        if (!row.courses) continue;
        const line = row.courses.find((item) => item.courseId.equals(id));
        const result = latest.find((item) => item.courseId.equals(id))?.result;
        const repeated = ['failed', 'unattended'].includes(result);
        assert.equal(line.creditHours, course.creditHours, label);
        assert.equal(line.isRepeated, repeated, label);
        assert.equal(line.pricePerHour, repeated ? 1000 : 800, label);
      }
    }
  });

  await t.test("Nour's Winter draft has exactly one unassigned paid course and its groups can be assigned", async () => {
    const studentId = '64-11872';
    const student = await mongoose.model('Student').findOne({ studentId });
    const winter = terms.find((term) => term.season === 'Winter' && term.academicYear === spring.academicYear);
    const requests = await mongoose.model('ExtraHoursRequest').find({ studentId: student._id }).lean();
    assert.ok(requests.length > 0 && requests.every((row) => row.termId.equals(winter._id)));
    const draft = await mongoose.model('StudentSchedule').findOne({ studentId: student._id, termId: winter._id })
      .populate('courseIds').populate({ path: 'slotIds', populate: { path: 'offeringId' } }).lean();
    assert.equal(draft.status, 'Draft');
    assert.ok(draft.courseIds.some(({ code }) => code === 'MATH 301'));
    const unassigned = [];
    for (const course of draft.courseIds) {
      const groups = draft.slotIds.filter((slot) => slot.offeringId.courseId.equals(course._id));
      if (!groups.length) {
        unassigned.push(course.code);
        continue;
      }
      const required = [['Lecture', course.lectureHours], ['Tutorial', course.tutorialHours], ['Lab', course.labHours]]
        .filter(([, hours]) => hours > 0).map(([type]) => type);
      assert.deepEqual(groups.map(({ type }) => type).sort(), required.sort(), course.code);
    }
    assert.deepEqual(unassigned, ['DMET 501']);
    const manual = draft.courseIds.find(({ code }) => code === 'DMET 501');
    assert.ok(requests.some((row) => row.settlementStatus === 'Paid' && row.courses.some((line) => line.courseId.equals(manual._id))));
    const path = `/slot-assignments/students/${studentId}/courses/${manual._id}`;
    let view = await call(advisor, `${path}?termId=${winter._id}`);
    for (const type of ['Lecture', 'Tutorial']) {
      const group = view.groups.find((row) => row.type === type && row.groupNumber === 1);
      view = await call(advisor, path, 'POST', { termId: winter._id, version: view.workspace.draft.version,
        slotId: group.id, definitionToken: group.definitionToken });
    }
    const assigned = await mongoose.model('StudentSchedule').findById(draft._id).populate('slotIds').lean();
    for (const [index, slot] of assigned.slotIds.entries()) {
      assert.ok(assigned.slotIds.slice(index + 1).every((other) => !findSessionClash(slot, other, false)),
        'the completed Winter timetable must be clash-free');
    }
  });

  await t.test('every published offering passes the administrator publication checks', async () => {
    const published = await mongoose.model('CourseOffering').find({ isPublished: true }).select('_id');
    for (const offering of published) {
      const detail = await call(admin, `/course-offerings/${offering.id}`);
      assert.deepEqual(detail.publicationReadiness.blockers, [], detail.courseId.code);
      assert.equal(detail.publicationReadiness.ready, true, detail.courseId.code);
    }
  });

  await t.test('every derived workflow status has a student visible on the dashboard', async () => {
    const found = new Set();
    for (const term of terms) {
      let page = 1;
      let result;
      do {
        result = await call(coordinator, `/workflow-dashboard?termId=${term._id}&page=${page}`);
        for (const item of result.items) found.add(item.workflowStatus);
        page += 1;
      } while ((page - 1) * result.pageSize < result.total);
    }
    assert.deepEqual(Object.values(WORKFLOW_STATUSES).flat().filter((status) => !found.has(status)), []);
  });

  await t.test('former advisor, transcripts, academic boundaries and bachelor exception', async () => {
    const activity = await call(coordinator, '/schedule-activity?q=64-16702');
    assert.ok(activity.items.some((row) => row.staff?.email === 'yasmine.nabil@guc.edu.eg' && row.action === 'Processed'));
    const rima = await mongoose.model('Student').findOne({ studentId: '61-19101' });
    assert.equal(rima.completedHours, 157);
    const { _id: courseId } = await mongoose.model('Course').findOne({ code: 'CSEN 501' });
    const ask = (reason, expected) => call(advisor, '/mandatory-course-removals', 'POST',
      { studentId: rima.studentId, courseId, reason, note: 'CSEN 501 and CSEN 503 would both need to be repeated.' }, expected);
    await ask('Completed more than 157 hours', 409);
    await ask('Second-makeup eligibility', 409);
    await ask('Restricted course pair', 201);
    const denied = await call(advisor, '/bachelor-projects/students/61-19101');
    assert.equal(denied.eligibility.failedCourses.length, 3);
    assert.equal(denied.eligibility.eligible, false);
    const path = '/bachelor-projects/students/61-19102';
    const candidate = await call(advisor, path);
    assert.equal(candidate.eligibility.failedCourses.length, 2);
    assert.equal(candidate.eligibility.eligible, true);
    const project = await call(advisor, path, 'PUT', { termId, version: null, selected: true });
    assert.ok(project.terms.find((term) => term.id === termId).selected);
    const secondSeason = project.terms.find((term) => term.academicYear === spring.academicYear && term.season === 'Winter');
    await call(advisor, path, 'PUT', { termId: secondSeason.id, version: null, selected: true }, 409);
    for (const [id, code, seasons] of [['67-12045', 'CHEMt 102', ['Winter', 'Summer']],
      ['61-10561', 'CSEN 301', ['Winter', 'Makeup 1', 'Makeup 2']]]) {
      const history = await call(advisor, `/academic-history/${id}`);
      const attempts = history.completed.filter((row) => row.code === code);
      assert.deepEqual(attempts.map((row) => row.season).sort(), seasons.sort());
      assert.equal(attempts.filter((row) => row.result === 'passed').length, 1);
    }
  });

  await t.test('a complete draft submits and an unfinished private draft stays editable', async () => {
    const Plan = mongoose.model('GraduationPlan');
    const Student = mongoose.model('Student');
    const draftOf = async (id) => Plan.findOne({ studentId: (await Student.findOne({ studentId: id }))._id }).orFail();
    const complete = await draftOf('58-18203');
    const incomplete = await draftOf('58-10654');
    const blocked = await call('sherif.galal@guc.edu.eg', `/graduation-plans/${incomplete._id}/submit`, 'PATCH', {}, 409);
    assert.match(JSON.stringify(blocked), /CSEN 605/);
    await call(advisor, `/graduation-plans/${complete._id}/submit`, 'PATCH', {});
    const plans = await Plan.find({ status: { $in: ['Submitted', 'Accepted'] } }).lean();
    for (const { entries } of plans) {
      for (const { courseId, termId } of entries) {
        assert.ok(await mongoose.model('CourseOffering').exists({ courseId, termId, isPublished: true }),
          `missing published plan offering ${courseId} / ${termId}`);
      }
    }
    assert.equal(new Set(complete.entries.map((row) => String(row.termId))).size, 3);
    const path = `/graduation-plans/${complete._id}`;
    assert.equal((await call(coordinator, path)).plan.status, 'Submitted');
    await call(advisor, path, 'DELETE', undefined, 409);
    await call(coordinator, path + '/decision', 'PATCH', { decision: 'Accepted', responseNote: 'All remaining courses fit.' });
    assert.equal((await call('kareem.fawzy@student.guc.edu.eg', '/graduation-plans/me')).plan.status, 'Accepted');
  });

  await t.test('two pending requests compete for one real seat', async () => {
    const requests = [];
    for (const id of ['64-10234', '58-10987']) {
      const list = await call(coordinator, `/slot-change-requests?q=${id}&status=Pending`);
      const request = list.items.find((row) => row.currentSlot.course.code === 'CSEN 503');
      const detail = await call(coordinator, `/slot-change-requests/${request.id}`);
      const seat = detail.alternatives.find((slot) => slot.groupNumber === 5);
      assert.equal(seat.remainingCapacity, 1);
      assert.equal(seat.clashes.length, 0);
      requests.push({ id: request.id, slotId: seat.id });
    }
    assert.equal(requests[0].slotId, requests[1].slotId);
    const results = await Promise.all(requests.map(({ id, slotId }) =>
      call(coordinator, `/slot-change-requests/${id}/decision`, 'PATCH', { decision: 'Approved', replacementSlotId: slotId }, null)));
    assert.deepEqual(results.map((row) => row.status).sort(), [200, 409]);
    assert.equal(await mongoose.model('StudentSchedule').countDocuments({ slotIds: requests[0].slotId }), 1);
    assert.equal((await mongoose.model('Slot').findById(requests[0].slotId)).assignedCount, 1);
  });

  await t.test('wallet exact balance and unpaid reversal reconcile after live decisions', async () => {
    const abdelrahman = 'abdelrahman.wasfy@student.guc.edu.eg';
    const mixed = (await call(abdelrahman, '/extra-hours-requests/me')).items.find((row) => row.status === 'Pending');
    assert.deepEqual(mixed.courses.map((row) => [row.code, row.pricePerHour, row.subtotal]),
      [['CSEN 401', 1000, 4000], ['MNGT 601', 800, 1600]]);
    assert.equal(mixed.totalCost, 5600);
    await call(coordinator, `/extra-hours-requests/${mixed.id}/decision`, 'PATCH', { decision: 'Approved', responseNote: 'Both courses confirmed.' });
    const karim = 'karim.mostafa@student.guc.edu.eg';
    const requests = await call(karim, '/extra-hours-requests/me');
    const payable = requests.items.find((row) => row.settlementStatus === 'Awaiting Payment Choice');
    assert.equal(payable.totalCost, 3200);
    assert.equal((await call(karim, '/wallet')).balance, payable.totalCost);
    const payment = { requestId: payable.id, settlementOption: 'Pay Now', method: 'Wallet' };
    const { record } = await call(karim, '/payments/me', 'POST', payment, 201);
    assert.equal(record.status, 'Paid');
    await call(karim, '/payments/me', 'POST', payment, 409);
    const wallet = await call(karim, '/wallet');
    assert.equal(wallet.balance, 0);
    assert.equal(wallet.transactions.length, 2);
    assert.equal((await call(coordinator, `/financial-records/${record.id}`)).record.reference, record.reference);
    const ahmed = 'ahmed.ahmedmakhlouf@student.guc.edu.eg';
    const deferred = (await call(ahmed, '/payments/me')).items.find((row) => row.kind === 'Deferred charge');
    const before = await call(ahmed, '/wallet');
    const path = `/financial-records/${deferred.id}/reversal`;
    const cancelled = await call(coordinator, path, 'PATCH', { responseNote: 'Removed from next installment.' });
    assert.equal(cancelled.record.status, 'Cancelled');
    await call(coordinator, path, 'PATCH', {}, 409);
    assert.deepEqual(await call(ahmed, '/wallet'), before);
    const mine = (await call(ahmed, '/extra-hours-requests/me')).items.find((row) => row.id === deferred.request.id);
    assert.equal(mine.settlementStatus, 'Cancelled');
  });

  await t.test('build, edit and remove a course and its groups on an empty draft', async () => {
    const id = '64-19013';
    const coursePath = `/schedules/students/${id}/courses`;
    const view = await call(advisor, `/eligible-courses/students/${id}?termId=${termId}`);
    const course = view.courses.find((item) => item.code === 'COMM 401');
    assert.ok(course?.canAdd);
    const added = await call(advisor, coursePath, 'POST', { termId, courseId: course.id, version: view.draft.version });
    assert.ok(added.selectedCourses.some((row) => row.id === course.id));
    const slots = `/slot-assignments/students/${id}/courses/${course.id}`;
    let current = await call(advisor, `${slots}?termId=${termId}`);
    const assign = async (method, type, number) => {
      const group = current.groups.find((row) => row.type === type && row.groupNumber === number);
      current = await call(advisor, slots, method, {
        termId, version: current.workspace.draft.version, slotId: group.id, definitionToken: group.definitionToken,
        ...(method === 'PATCH' && { currentSlotId: group.currentSlotId }),
      });
    };
    await assign('POST', 'Lecture', 1);
    await assign('POST', 'Tutorial', 1);
    await assign('POST', 'Lab', 1);
    await assign('DELETE', 'Lab', 1);
    await assign('PATCH', 'Tutorial', 2);
    const removed = await call(advisor, coursePath, 'DELETE', { termId, courseId: course.id, version: current.workspace.draft.version });
    assert.equal(removed.selectedCourses.length, 0);
  });

  await t.test('two editable drafts can compete for the final COMM 401 lab place', async () => {
    const course = await mongoose.model('Course').findOne({ code: 'COMM 401' });
    const newDraft = '64-19013';
    const eligible = await call(advisor, `/eligible-courses/students/${newDraft}?termId=${termId}`);
    await call(advisor, `/schedules/students/${newDraft}/courses`, 'POST',
      { termId, version: eligible.draft.version, courseId: course._id });
    const attempts = [];
    for (const id of [newDraft, '64-19010']) {
      const path = `/slot-assignments/students/${id}/courses/${course._id}`;
      let view = await call(advisor, `${path}?termId=${termId}`);
      const payload = (type, number) => {
        const group = view.groups.find((row) => row.type === type && row.groupNumber === number);
        return { termId, version: view.workspace.draft.version, slotId: group.id, definitionToken: group.definitionToken,
          ...(group.currentSlotId && { currentSlotId: group.currentSlotId }) };
      };
      if (id === newDraft) view = await call(advisor, path, 'POST', payload('Lecture', 1));
      view = await call(advisor, path, id === newDraft ? 'POST' : 'PATCH', payload('Tutorial', 4));
      attempts.push({ path, body: payload('Lab', 4) });
    }
    assert.equal(attempts[0].body.slotId, attempts[1].body.slotId);
    const results = await Promise.all(attempts.map(({ path, body }) => call(advisor, path, 'POST', body, null)));
    assert.deepEqual(results.map((row) => row.status).sort(), [200, 409]);
    const lab = await mongoose.model('Slot').findById(attempts[0].body.slotId);
    assert.equal(lab.assignedCount, 1);
    assert.equal(await mongoose.model('StudentSchedule').countDocuments({ slotIds: lab._id }), 1);
  });

  await t.test('catalogue sample files exercise atomic validation, preview, update and insert', async () => {
    const post = (data, preview = false, status = 200) =>
      call(admin, '/courses/import' + (preview ? '?dryRun=true' : ''), 'POST', data, status);
    const good = await readFile(new URL('demo-catalogue.csv', docs), 'utf8');
    const bad = await readFile(new URL('demo-catalogue-invalid.csv', docs), 'utf8');
    const Course = mongoose.model('Course');
    const before = await Course.countDocuments();
    const invalid = await post(bad, false, 400);
    assert.ok(invalid.details.some(({ line }) => line === 3));
    const preview = await post(good, true);
    assert.deepEqual([preview.data.created, preview.data.updated], [1, 1]);
    assert.equal(await Course.countDocuments(), before);
    await post(good);
    const repeat = await post(good);
    assert.deepEqual([repeat.data.created, repeat.data.updated], [0, 2]);
    assert.equal(await Course.countDocuments(), before + 1);
  });
});
