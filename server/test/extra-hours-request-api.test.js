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
import CourseOffering from '../models/course-offering.js';
import ExtraHoursRequest from '../models/extra-hours-request.js';
import GraduationPlan from '../models/graduation-plan.js';
import Instructor from '../models/instructor.js';
import Notification from '../models/notification.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';

// Req 83-87, 95-96: extra-hours requests
test('extra-hours request API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('extra_hours_request_test'));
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

  await ExtraHoursRequest.init();
  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({ fullName: 'Assigned', email: 'assigned@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const otherAdvisor = await Advisor.create({ fullName: 'Other', email: 'other@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const removedAdvisor = await Advisor.create({ fullName: 'Removed', email: 'removed@guc.edu.eg', passwordHash, inAdvisingSystem: false });

  const day = 86400000;
  const term = await AcademicTerm.create({
    season: 'Spring', academicYear: '2026/2027', termStart: new Date(Date.now() + 30 * day), termEnd: new Date(Date.now() + 150 * day),
    teachingStart: new Date(Date.now() + 30 * day), teachingEnd: new Date(Date.now() + 130 * day),
    advisingDeadline: new Date(Date.now() + 10 * day), swapDeadline: new Date(Date.now() + 20 * day), createdBy: admin._id,
  });
  const instructor = await Instructor.create({ fullName: 'Dr. Test', email: 'instructor@guc.edu.eg' });
  const makeCourse = async (code, creditHours, isPublished = true) => {
    const course = await Course.create({
      code, name: `Course ${code}`, creditHours, type: 'core', studyPlan: [{ major: 'CS', semester: 4 }], offeringSeasons: ['Spring'], createdBy: admin._id,
    });
    await CourseOffering.create({
      courseId: course._id, termId: term._id, instructorIds: [instructor._id], eligibleGroups: [{ major: 'CS', semester: 4 }], isPublished, createdBy: admin._id,
    });
    return course;
  };
  const baseCourse = await makeCourse('CSEN 100', 28);
  const repeated = await makeCourse('CSEN 401', 2);
  const fresh = await makeCourse('CSEN 402', 1);
  const big = await makeCourse('CSEN 403', 4);
  const passed = await makeCourse('CSEN 404', 1);
  const unpublished = await makeCourse('CSEN 405', 1, false);

  let n = 0;
  const makeStudent = async (extra = {}, draftCourses = [baseCourse]) => {
    n += 1;
    const student = await Student.create({
      fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`, passwordHash,
      studentId: `64-${10000 + n}`, studentType: 'Advising', major: 'CS', currentSemester: 7, gpa: 2, advisorId: advisor._id, ...extra,
    });
    if (draftCourses) await StudentSchedule.create({ studentId: student._id, termId: term._id, courseIds: draftCourses.map(({ _id }) => _id) });
    return student;
  };
  const student = await makeStudent();
  await AcademicRecord.create({ studentId: student._id, courseId: repeated._id, academicYear: '2024/2025', season: 'Spring', result: 'failed', grade: '5.0' });
  await AcademicRecord.create({ studentId: student._id, courseId: passed._id, academicYear: '2024/2025', season: 'Spring', result: 'passed', grade: '2.0' });

  const send = (actor, owner, courses, note) => call('POST', '/api/extra-hours-requests', actor, {
    studentId: owner.studentId, courseIds: courses.map(({ _id }) => String(_id)), ...(note && { note }),
  });
  const decide = (id, decision, actor = coordinator, responseNote = 'Checked.') =>
    call('PATCH', `/api/extra-hours-requests/${id}/decision`, actor, { decision, responseNote });
  const list = (query = '', actor = coordinator) => call('GET', `/api/extra-hours-requests?${query}`, actor);
  let firstId;

  await t.test('only the assigned advisor in the advising system can request', async () => {
    assert.equal((await call('POST', '/api/extra-hours-requests')).status, 401);
    assert.equal((await send(coordinator, student, [fresh])).status, 403);
    assert.equal((await send(student, student, [fresh])).status, 403);
    assert.equal((await send(otherAdvisor, student, [fresh])).status, 403);
    const owned = await makeStudent({ advisorId: removedAdvisor._id });
    assert.equal((await send(removedAdvisor, owned, [fresh])).status, 403);
  });

  await t.test('a probation student cannot receive extra hours', async () => {
    const probation = await makeStudent({ gpa: 3.7 }, []);
    assert.match((await send(advisor, probation, [fresh])).body.message, /Probation/);
  });

  await t.test('a draft schedule is not required', async () => {
    const noDraft = await makeStudent({}, null);
    const created = await send(advisor, noDraft, [fresh]);
    assert.equal(created.status, 201);
    assert.equal((await decide(created.body.request.id, 'Approved')).status, 200);
    await ExtraHoursRequest.deleteOne({ _id: created.body.request.id });
  });

  await t.test('a request needs a requestable course', async () => {
    assert.equal((await send(advisor, student, [])).status, 400);
    assert.equal((await send(advisor, student, [passed])).status, 409);
    assert.equal((await send(advisor, student, [unpublished])).status, 409);
    assert.equal((await send(advisor, student, [baseCourse])).status, 409);
  });

  await t.test('not graduating within a year: at most three hours above the standard allowance', async () => {
    assert.match((await send(advisor, student, [big])).body.message, /32 credit hours, above their limit of 31/);
  });

  await t.test('an Accepted graduation plan raises the cap to 34 (reqs 83, 113)', async () => {
    const graduating = await makeStudent({ currentSemester: 9 }, [{ _id: baseCourse._id }]);
    // Semester 9 without a plan: 24 + 3 = 27; 28 already selected → no room for 4 more
    assert.match((await send(advisor, graduating, [big])).body.message, /above their limit of 27/);
    await GraduationPlan.create({
      studentId: graduating._id, createdBy: advisor._id, status: 'Accepted', entries: [], submittedAt: new Date(),
    });
    const options = await call('GET', `/api/extra-hours-requests/options/${graduating.studentId}`, advisor);
    assert.equal(options.body.options.maximumHours, 34);
    // 28 + 4 = 32 ≤ 34
    const created = await send(advisor, graduating, [big]);
    assert.equal(created.status, 201);
    assert.equal(created.body.request.eligibility.maximumHours, 34);
    // Still cannot exceed 34 even with an Accepted plan
    const nearCap = await makeStudent({ currentSemester: 9 }, [{ _id: baseCourse._id }, { _id: big._id }]);
    await GraduationPlan.create({
      studentId: nearCap._id, createdBy: advisor._id, status: 'Accepted', entries: [], submittedAt: new Date(),
    });
    // 28 + 4 = 32 selected; +2 +1 = 35 > 34
    assert.match((await send(advisor, nearCap, [repeated, fresh])).body.message, /above their limit of 34/);
    // Leave later list totals unchanged
    await ExtraHoursRequest.deleteOne({ _id: created.body.request.id });
  });

  const acceptPlan = (owner, status = 'Accepted') => GraduationPlan.create({
    studentId: owner._id, createdBy: advisor._id, status, entries: [], submittedAt: new Date(),
  });

  await t.test('an Accepted plan allows exactly 34 hours, and approval revalidates with the same cap', async () => {
    const graduating = await makeStudent({ currentSemester: 9 }, [{ _id: baseCourse._id }]);
    await acceptPlan(graduating);
    // 28 + 4 + 2 = 34
    const created = await send(advisor, graduating, [big, repeated]);
    assert.equal(created.status, 201);
    assert.equal(created.body.request.eligibility.graduatingWithinYear, true);
    const approved = await decide(created.body.request.id, 'Approved');
    assert.equal(approved.status, 200);
    assert.equal(approved.body.request.status, 'Approved');
    await ExtraHoursRequest.deleteOne({ _id: created.body.request.id });
  });

  await t.test('a Submitted plan does not raise the cap', async () => {
    const submitted = await makeStudent({ currentSemester: 9 }, [{ _id: baseCourse._id }]);
    await acceptPlan(submitted, 'Submitted');
    const options = await call('GET', `/api/extra-hours-requests/options/${submitted.studentId}`, advisor);
    assert.equal(options.body.options.graduatingWithinYear, false);
    assert.equal(options.body.options.maximumHours, 27);
    assert.match((await send(advisor, submitted, [big])).body.message, /above their limit of 27/);
  });

  await t.test('a probation student with an Accepted plan still cannot receive extra hours', async () => {
    const probation = await makeStudent({ currentSemester: 9, gpa: 3.8 }, []);
    await acceptPlan(probation);
    const options = await call('GET', `/api/extra-hours-requests/options/${probation.studentId}`, advisor);
    assert.equal(options.body.options.graduatingWithinYear, true);
    assert.equal(options.body.options.maximumHours, 18);
    const refused = await send(advisor, probation, [fresh]);
    assert.equal(refused.status, 409);
    assert.match(refused.body.message, /Probation/);
  });

  await t.test('a graduating flag or limit sent by the client is ignored', async () => {
    const owner = await makeStudent({ currentSemester: 9 }, [{ _id: baseCourse._id }]);
    const refused = await call('POST', '/api/extra-hours-requests', advisor, {
      studentId: owner.studentId, courseIds: [String(big._id)], graduatingWithinYear: true, maximumHours: 34,
    });
    assert.equal(refused.status, 409);
    assert.match(refused.body.message, /above their limit of 27/);
  });

  await t.test('an unattended course is priced as repeated', async () => {
    const owner = await makeStudent();
    await AcademicRecord.create({ studentId: owner._id, courseId: fresh._id, academicYear: '2024/2025', season: 'Spring', result: 'unattended' });
    const options = await call('GET', `/api/extra-hours-requests/options/${owner.studentId}`, advisor);
    const course = options.body.options.courses.find(({ code }) => code === 'CSEN 402');
    assert.equal(course.isRepeated, true);
    assert.equal(course.pricePerHour, 1000);
  });

  await t.test('34 hours is the maximum for everyone', async () => {
    const third = await makeStudent({ currentSemester: 3 }, [{ _id: baseCourse._id }, { _id: big._id }]);
    assert.match((await send(advisor, third, [repeated, fresh])).body.message, /above their limit of 34/);
  });

  await t.test('the server works out the hours and itemized cost', async () => {
    const options = await call('GET', `/api/extra-hours-requests/options/${student.studentId}`, advisor);
    assert.equal(options.status, 200);
    assert.deepEqual(options.body.options.courses.map(({ code }) => code), ['CSEN 401', 'CSEN 402', 'CSEN 403']);
    assert.equal(options.body.options.maximumHours, 31);

    const created = await send(advisor, student, [repeated, fresh], 'Needed this term.');
    assert.equal(created.status, 201);
    const { request } = created.body;
    firstId = request.id;
    assert.equal(request.status, 'Pending');
    assert.equal(request.settlementStatus, null);
    assert.equal(request.totalHours, 3);
    assert.equal(request.totalCost, 2800);
    assert.deepEqual(request.courses.map(({ pricePerHour, subtotal }) => [pricePerHour, subtotal]), [[1000, 2000], [800, 800]]);
    assert.deepEqual(request.eligibility, { isProbation: false, standardAllowance: 28, graduatingWithinYear: false, maximumHours: 31 });
    assert.equal(await StudentWorkflowEvent.countDocuments({ referenceId: firstId, scope: 'approval', state: 'Pending' }), 1);
  });

  await t.test('client prices and totals are ignored', async () => {
    const owner = await makeStudent();
    const created = await call('POST', '/api/extra-hours-requests', advisor, { studentId: owner.studentId, courseIds: [String(fresh._id)], totalCost: 1 });
    assert.equal(created.status, 201);
    assert.equal(created.body.request.totalCost, 800);
  });

  await t.test('one pending request per student', async () => {
    assert.match((await send(advisor, student, [fresh])).body.message, /pending/);
  });

  await t.test('two requests at once: only one succeeds', async () => {
    const owner = await makeStudent();
    const results = await Promise.all([send(advisor, owner, [fresh]), send(advisor, owner, [fresh])]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [201, 409]);
  });

  await t.test('Coordinators see all and search by student ID', async () => {
    assert.equal((await list()).body.total, 3);
    assert.equal((await list(`q=${student.studentId}`)).body.total, 1);
    assert.equal((await list('q=99-')).body.total, 0);
  });

  await t.test('filters cover advisor, decision and settlement', async () => {
    assert.equal((await list(`advisor=${advisor._id}`)).body.total, 3);
    assert.equal((await list(`advisor=${otherAdvisor._id}`)).body.total, 0);
    assert.equal((await list('status=Pending')).body.total, 3);
    assert.equal((await list('settlementStatus=Awaiting Payment Choice')).body.total, 0);
    assert.equal((await list('settlementOption=Pay Now')).body.total, 0);
    assert.equal((await list('status=Nope')).status, 400);
    assert.equal((await list('', admin)).status, 403);
    assert.equal((await list('', student)).status, 403);
  });

  await t.test('an advisor sees only their own requests and assigned students', async () => {
    assert.equal((await list('', advisor)).body.total, 3);
    assert.equal((await list('', otherAdvisor)).body.total, 0);
    assert.equal((await call('GET', `/api/extra-hours-requests/${firstId}`, otherAdvisor)).status, 403);
    assert.equal((await call('GET', `/api/extra-hours-requests/${firstId}`, advisor)).status, 200);
    assert.equal((await call('GET', `/api/extra-hours-requests/${new mongoose.Types.ObjectId()}`, coordinator)).status, 404);
  });

  await t.test('only the Coordinator decides, and a note is required', async () => {
    assert.equal((await decide(firstId, 'Approved', advisor)).status, 403);
    assert.equal((await decide(firstId, 'Approved', coordinator, '')).status, 400);
  });

  await t.test('approval awaits a payment choice and activates nothing', async () => {
    const approved = await decide(firstId, 'Approved');
    assert.equal(approved.status, 200);
    assert.equal(approved.body.request.status, 'Approved');
    assert.equal(approved.body.request.settlementStatus, 'Awaiting Payment Choice');
    assert.deepEqual(approved.body.request.history.map(({ status }) => status), ['Awaiting Payment Choice', 'Approved', 'Pending']);
    assert.equal(approved.body.request.history.find((entry) => entry.status === 'Approved').note, 'Checked.');
    const schedule = await StudentSchedule.findOne({ studentId: student._id }).lean();
    assert.deepEqual(schedule.courseIds.map(String), [String(baseCourse._id)]);
    assert.ok(await StudentWorkflowEvent.exists({ referenceId: firstId, scope: 'approval', state: 'Resolved' }));
    assert.ok(await StudentWorkflowEvent.exists({ referenceId: firstId, scope: 'paymentChoice', state: 'Awaiting Payment Choice' }));
    assert.equal((await list('settlementStatus=Awaiting Payment Choice')).body.total, 1);
  });

  await t.test('approved hours still count toward the limit', async () => {
    assert.match((await send(advisor, student, [big])).body.message, /35 credit hours/);
  });

  await t.test('a course in an active request cannot be requested again', async () => {
    const options = await call('GET', `/api/extra-hours-requests/options/${student.studentId}`, advisor);
    assert.deepEqual(options.body.options.courses.map(({ code }) => code), ['CSEN 403']);
    const again = await send(advisor, student, [fresh]);
    assert.equal(again.status, 409);
    assert.match(again.body.message, /already requested/);
  });

  await t.test('an approved request cannot be decided or withdrawn again', async () => {
    assert.equal((await decide(firstId, 'Rejected')).status, 409);
    assert.equal((await call('PATCH', `/api/extra-hours-requests/${firstId}/withdraw`, advisor)).status, 409);
  });

  await t.test('approval revalidates the rules', async () => {
    const owner = await makeStudent();
    const { body } = await send(advisor, owner, [fresh]);
    await Student.updateOne({ _id: owner._id }, { $set: { gpa: 4 } });
    assert.match((await decide(body.request.id, 'Approved')).body.message, /Probation/);
  });

  await t.test('two decisions at once: only one succeeds', async () => {
    const owner = await makeStudent();
    const { body } = await send(advisor, owner, [fresh]);
    const results = await Promise.all([decide(body.request.id, 'Approved'), decide(body.request.id, 'Rejected')]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
  });

  await t.test('rejection records the decision without a settlement', async () => {
    const owner = await makeStudent();
    const { body } = await send(advisor, owner, [fresh]);
    const rejected = await decide(body.request.id, 'Rejected');
    assert.equal(rejected.body.request.status, 'Rejected');
    assert.equal(rejected.body.request.settlementStatus, null);
  });

  await t.test('only the requesting advisor can withdraw, once', async () => {
    const owner = await makeStudent();
    const { body } = await send(advisor, owner, [fresh]);
    const path = `/api/extra-hours-requests/${body.request.id}/withdraw`;
    assert.equal((await call('PATCH', path, otherAdvisor)).status, 403);
    assert.equal((await call('PATCH', path, coordinator)).status, 403);
    const withdrawn = await call('PATCH', path, advisor);
    assert.equal(withdrawn.status, 200);
    assert.equal(withdrawn.body.request.status, 'Withdrawn');
    assert.ok(await StudentWorkflowEvent.exists({ referenceId: body.request.id, scope: 'approval', state: 'Resolved' }));
    assert.equal((await call('PATCH', path, advisor)).status, 409);
    assert.equal((await send(advisor, owner, [fresh])).status, 201);
  });

  await t.test('an advising student sees only their own status and history', async () => {
    const mine = await call('GET', '/api/extra-hours-requests/me', student);
    assert.equal(mine.status, 200);
    assert.equal(mine.body.items.length, 1);
    assert.equal(mine.body.items[0].id, firstId);
    assert.equal(mine.body.items[0].history.length, 3);
    const normal = await makeStudent({ studentType: 'Normal' }, null);
    assert.equal((await call('GET', '/api/extra-hours-requests/me', normal)).status, 403);
    assert.equal((await call('GET', '/api/extra-hours-requests/me', advisor)).status, 403);
  });

  // Req 120
  await t.test('every Coordinator is told about each new request, with a link to it', async () => {
    const notice = await Notification.findOne({ userId: coordinator._id, link: `/extra-hours-requests/${firstId}` }).lean();
    assert.equal(notice.message, `Assigned requested 3 credit hours of extra hours for ${student.fullName} (${student.studentId}).`);
    const before = await Notification.countDocuments({ userId: coordinator._id });
    const owner = await makeStudent();
    await Promise.all([send(advisor, owner, [fresh]), send(advisor, owner, [fresh])]);
    assert.equal(await Notification.countDocuments({ userId: coordinator._id }), before + 1);
  });

  // Req 117
  await t.test('the student is told about the decision, with the hours, cost and a link to the request', async () => {
    const approved = await Notification.find({ userId: student._id }).lean();
    assert.equal(approved.length, 1);
    assert.equal(approved[0].link, `/my-extra-hours-requests/${firstId}`);
    assert.equal(approved[0].message, 'Your extra-hours request for 3 credit hours was approved. Choose to pay EGP 2,800.00 now or add it to your next installment. Note: Checked.');
    const owner = await makeStudent();
    const { body } = await send(advisor, owner, [fresh]);
    await decide(body.request.id, 'Rejected', coordinator, 'Not needed this term.');
    const rejected = await Notification.findOne({ userId: owner._id }).lean();
    assert.equal(rejected.message, 'Your extra-hours request for 1 credit hour was rejected. Note: Not needed this term.');
  });

  await t.test('requests and decisions are refused after the advising deadline day', async () => {
    const owner = await makeStudent();
    const { body } = await send(advisor, owner, [fresh]);
    await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: new Date(Date.now() - 2 * day) } });
    assert.equal((await send(advisor, student, [fresh])).status, 409);
    assert.equal((await call('GET', `/api/extra-hours-requests/options/${student.studentId}`, advisor)).status, 409);
    assert.equal((await decide(body.request.id, 'Approved')).status, 409);
  });
});
