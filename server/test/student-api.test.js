import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../models/user.js';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Student from '../models/student.js';
import AcademicTerm from '../models/academic-term.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import SlotChangeRequest from '../models/slot-change-request.js';
import SwapRequest from '../models/swap-request.js';
import { WORKFLOW_STATUSES } from '../services/student-workflow.js';
import { filterOptions } from '../utils/student-directory.js';

const dtoKeys = [
  'id', 'studentId', 'fullName', 'email', 'studentType', 'major', 'currentSemester',
  'advisingReasons', 'advisor', 'academicStanding', 'accountStatus', 'workflowStatus',
  'blockingStep', 'lastUpdated',
].sort();
const filterKeys = [
  'studentType', 'advisor', 'major', 'currentSemester', 'academicStanding',
  'workflowStatus', 'blockingStep', 'accountStatus', 'advisingReason', 'pendingRequestType',
].sort();

test('student API uses only an isolated disposable MongoDB', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  // Never use MONGO_URI or the application's connectDB/seed entry points.
  await mongoose.connect(mongo.getUri('student_directory_test'));
  await Promise.all([User.init(), AcademicTerm.init(), StudentSchedule.init()]);
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${server.address().port}`;
  const passwordHash = await bcrypt.hash('test-password-only', 4);
  const staff = (fullName, email, extra = {}) => ({ fullName, email, passwordHash, ...extra });
  const admin = await Admin.create(staff('Admin', 'admin@guc.edu.eg'));
  const coordinator = await Coordinator.create(staff('Coordinator', 'coordinator@guc.edu.eg'));
  const advisor = await Advisor.create(staff('Advisor One', 'advisor@guc.edu.eg', { inAdvisingSystem: true }));
  const outsideAdvisor = await Advisor.create(staff('Outside Advisor', 'outside@guc.edu.eg'));
  const historicalAdvisor = await Advisor.create(staff('Historical Advisor', 'historical@guc.edu.eg', { isActive: false }));
  const other = await User.create(staff('Other', 'other@guc.edu.eg'));
  const inactiveActor = await Admin.create(staff('Inactive Admin', 'inactive@guc.edu.eg', { isActive: false }));
  const makeStudent = (n, extra = {}) => ({
    fullName: `Student ${String(n).padStart(2, '0')}`,
    email: `student${n}@student.guc.edu.eg`, passwordHash, studentId: `64-${10000 + n}`,
    studentType: 'Normal', major: 'CS', currentSemester: 2, gpa: 2.1, ...extra,
  });
  const students = await Student.create([
    makeStudent(0, { fullName: 'Ada [x].*', studentType: 'Advising', major: null,
      currentSemester: 4, gpa: null, advisorId: historicalAdvisor._id, isActive: false,
      advisingReasons: ['failedCourses'],
      resetOtp: 'private-reset-data', resetOtpExpiry: new Date(), walletBalance: 500,
      assignedBy: coordinator._id,
      advisorHistory: [{ advisorId: advisor._id, assignedBy: coordinator._id }] }),
    makeStudent(1, { studentType: 'Advising', major: 'DMET', gpa: 3.7, advisorId: advisor._id,
      advisingReasons: ['undeclaredMajor'] }),
    makeStudent(2, { studentType: 'Advising', major: null, gpa: null,
      advisingReasons: ['unattendedCourses'] }),
    makeStudent(3, { fullName: 'same name' }),
    makeStudent(4, { fullName: 'SAME NAME' }),
    ...Array.from({ length: 27 }, (_, i) => makeStudent(i + 5)),
  ]);
  const token = (actor, extra = {}) => jwt.sign({ id: actor._id, ...extra }, process.env.JWT_SECRET);
  const request = async (path, actor = admin, options = {}) => {
    const response = await fetch(`${base}${path}`, {
      ...options,
      headers: { ...(actor ? { Cookie: `token=${token(actor)}` } : {}), ...options.headers },
    });
    return { status: response.status, body: await response.json(), headers: response.headers };
  };
  const list = (query = '', actor = admin) => request(`/api/students${query}`, actor);
  const detail = (student, actor = admin) => request(`/api/students/${student.studentId}`, actor);
  const termData = (academicYear, offset = 0) => {
    const now = Date.now() + offset;
    return {
      season: 'Winter', academicYear, termStart: new Date(now - 86400000),
      termEnd: new Date(now + 86400000), teachingStart: new Date(now - 86400000),
      teachingEnd: new Date(now + 86400000), advisingDeadline: new Date(now),
      swapDeadline: new Date(now), createdBy: admin._id,
    };
  };
  let term;

  await t.test('authentication, role scope, inactive actors, and no role spoofing', async () => {
    for (const path of ['/api/auth/me', '/api/students', `/api/students/${students[0].studentId}`]) {
      assert.equal((await request(path, null)).status, 401);
      assert.equal((await request(path, inactiveActor)).status, 401);
      assert.equal((await request(path, historicalAdvisor)).status, 401);
    }
    for (const actor of [students[1], other]) {
      assert.equal((await list('', actor)).status, 403);
      assert.equal((await detail(students[1], actor)).status, 403);
    }
    const spoof = await request('/api/students', null, {
      headers: { Cookie: `token=${token(students[1], { role: 'admin' })}`, 'x-user-role': 'admin' },
    });
    assert.equal(spoof.status, 403);
    assert.equal((await list('', coordinator)).body.total, 32);
    const scoped = await list('', advisor);
    assert.equal(scoped.body.total, 3);
    assert.ok(scoped.body.students.every((s) => s.studentType === 'Advising'));
    assert.equal((await detail(students[0], advisor)).status, 200);
    assert.equal((await detail(students[3], advisor)).status, 404);
    assert.equal((await list('?studentType=Normal', advisor)).body.total, 0);
    assert.deepEqual(scoped.body.filterOptions.studentType.map((o) => o.value), ['', 'Advising']);
    assert.equal((await list('', outsideAdvisor)).status, 403);
    assert.equal((await detail(students[1], outsideAdvisor)).status, 403);
  });

  await t.test('exact contracts, fixed pagination, stable case-insensitive sort and safe session', async () => {
    const first = await list();
    assert.equal(first.status, 200);
    assert.deepEqual(Object.keys(first.body).sort(), ['students', 'total', 'page', 'pageSize', 'filterOptions', 'term'].sort());
    assert.deepEqual(Object.keys(first.body.filterOptions).sort(), filterKeys);
    assert.equal(first.body.total, 32);
    assert.equal(first.body.pageSize, 25);
    assert.equal(first.body.students.length, 25);
    assert.equal(first.body.term, null);
    for (const options of Object.values(first.body.filterOptions)) {
      assert.equal(options[0].value, '');
      assert.match(options[0].label, /^All /);
      for (const option of options) {
        assert.deepEqual(Object.keys(option).sort(), ['label', 'value']);
        assert.equal(typeof option.value, 'string');
      }
    }
    const second = (await list('?page=2')).body;
    assert.equal(second.total, 32);
    assert.equal(second.students.length, 7);
    const combined = [...first.body.students, ...second.students];
    assert.equal(new Set(combined.map((s) => s.id)).size, 32);
    assert.deepEqual(combined.slice(1, 3).map((s) => s.studentId), [students[3].studentId, students[4].studentId]);
    assert.equal((await list('?page=3')).body.students.length, 0);
    for (const dto of combined) {
      assert.deepEqual(Object.keys(dto).sort(), dtoKeys);
      assert.equal(dto.workflowStatus, null);
      assert.equal(dto.blockingStep, null);
      assert.ok(Number.isFinite(Date.parse(dto.lastUpdated)));
    }
    const selected = (await detail(students[0])).body;
    assert.deepEqual(Object.keys(selected).sort(), ['student', 'term']);
    assert.deepEqual(selected.student, first.body.students[0]);
    assert.equal(selected.student.accountStatus, 'Inactive');
    assert.equal(selected.student.academicStanding, 'Not available');
    assert.deepEqual(selected.student.advisingReasons, ['failedCourses']);
    assert.deepEqual(selected.student.advisor, {
      id: historicalAdvisor.id, fullName: historicalAdvisor.fullName, email: historicalAdvisor.email,
    });
    const me = await request('/api/auth/me', students[1]);
    assert.equal(me.status, 200);
    assert.equal(me.body.user.role, 'student');
    assert.equal(me.body.user.id, students[1].id);
    for (const payload of [selected, first.body, me.body]) {
      assert.doesNotMatch(JSON.stringify(payload), /passwordHash|resetOtp|walletBalance|assignedBy|advisorHistory|private-reset-data/);
    }
    const login = await request('/api/auth/login', null, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: admin.email, password: 'test-password-only' }),
    });
    assert.equal(login.status, 200);
    assert.equal(login.body.message, 'Logged in');
    assert.match(login.headers.get('set-cookie'), /HttpOnly/);
    assert.doesNotMatch(login.headers.get('set-cookie'), /Secure/);
  });

  await t.test('own session preserves GPA, safe advisor details and dangling assignment references', async () => {
    const assigned = await request('/api/auth/me', students[1]);
    assert.equal(assigned.status, 200);
    assert.deepEqual(assigned.body, { user: {
      id: students[1].id, _id: students[1].id, fullName: students[1].fullName,
      email: students[1].email, role: 'student', isActive: true,
      studentId: students[1].studentId, studentType: 'Advising', major: 'DMET',
      currentSemester: 2, gpa: 3.7, academicStanding: 'Probation', workflowStatus: null, advisorId: advisor.id,
      advisor: { id: advisor.id, fullName: advisor.fullName, email: advisor.email },
      advisorRemoved: false,
    } });
    const unassigned = await request('/api/auth/me', students[2]);
    assert.equal(unassigned.status, 200);
    assert.equal(unassigned.body.user.gpa, null);
    assert.equal(unassigned.body.user.academicStanding, 'Not available');
    assert.equal(unassigned.body.user.advisor, null);
    assert.equal(unassigned.body.user.advisorId, null);
    const normal = await request('/api/auth/me', students[3]);
    assert.equal(normal.body.user.gpa, 2.1);
    assert.equal(normal.body.user.academicStanding, 'Good');
    const danglingId = new mongoose.Types.ObjectId();
    try {
      await Student.collection.updateOne({ _id: students[2]._id }, { $set: {
        advisorId: historicalAdvisor._id, resetOtp: 'private-session-reset', walletBalance: 900,
        assignedBy: coordinator._id,
        advisorHistory: [{ advisorId: advisor._id, assignedBy: coordinator._id }],
      } });
      const historical = await request('/api/auth/me', students[2]);
      assert.equal(historical.status, 200);
      assert.equal(historical.body.user.gpa, null);
      assert.equal(historical.body.user.academicStanding, 'Not available');
      assert.equal(historical.body.user.advisorId, historicalAdvisor.id);
      assert.deepEqual(historical.body.user.advisor, {
        id: historicalAdvisor.id, fullName: historicalAdvisor.fullName, email: historicalAdvisor.email,
      });
      await Student.collection.updateOne({ _id: students[2]._id }, { $set: { advisorId: danglingId } });
      const dangling = await request('/api/auth/me', students[2]);
      assert.equal(dangling.status, 200);
      assert.equal(dangling.body.user.advisorId, String(danglingId));
      assert.equal(dangling.body.user.advisor, null);
      assert.equal(dangling.body.user.gpa, null);
      assert.equal(dangling.body.user.academicStanding, 'Not available');
      await Student.collection.updateOne({ _id: students[2]._id }, { $set: { advisorId: null, advisorRemovedAt: new Date() } });
      const reassigning = await request('/api/auth/me', students[2]);
      assert.equal(reassigning.body.user.advisor, null);
      assert.equal(reassigning.body.user.advisorRemoved, true);
      for (const payload of [assigned.body, unassigned.body, historical.body, dangling.body, reassigning.body]) {
        assert.doesNotMatch(JSON.stringify(payload), /passwordHash|resetOtp|walletBalance|assignedBy|advisorHistory|private-session-reset|addedBy|addedAt/);
      }
    } finally {
      await Student.collection.updateOne({ _id: students[2]._id }, { $set: { advisorId: null }, $unset: { advisorRemovedAt: '' } });
    }
    const staffSession = await request('/api/auth/me', admin);
    for (const key of ['gpa', 'advisor', 'advisorId', 'advisorRemoved']) assert.equal(key in staffSession.body.user, false);
  });

  await t.test('Req 6: workflow choices list every status of the student types in scope', async () => {
    const values = (options) => options.workflowStatus.map((option) => option.value).sort();
    const expected = (states) => ['', ...states, 'not-available'].sort();
    const allOptions = (await list()).body.filterOptions;
    assert.deepEqual(values(allOptions), expected([...WORKFLOW_STATUSES.Advising, ...WORKFLOW_STATUSES.Normal]));
    assert.deepEqual(values((await list('', advisor)).body.filterOptions), expected(WORKFLOW_STATUSES.Advising));
    assert.deepEqual(values((await list('?q=missing&studentType=Normal&page=99')).body.filterOptions), values(allOptions));
    assert.deepEqual(values(await filterOptions({ role: 'student', studentType: 'Normal' }, null)), expected(WORKFLOW_STATUSES.Normal));
    assert.deepEqual(values(await filterOptions({ role: 'student', _id: { $exists: false } }, null)), expected([]));
    for (const state of ['Swap Request Open', 'Change Request Pending', 'Pending Approval',
      'Awaiting Payment Choice', 'Deferred to Next Installment', 'Ready to Process', 'Reopened']) {
      const response = await list(`?workflowStatus=${encodeURIComponent(state)}`);
      assert.equal(response.status, 200);
      assert.equal(response.body.total, 0);
    }
    const pendingTypes = (options) => options.pendingRequestType.map((option) => option.value);
    assert.ok(pendingTypes(allOptions).includes('swap'));
    assert.deepEqual(pendingTypes((await list('', advisor)).body.filterOptions).sort(), [
      '', 'exitExam', 'extraHours', 'mandatoryCourseRemoval', 'none', 'paymentChoice', 'slotChange',
    ]);
  });

  await t.test('all eight filters, literal trimmed OR search, AND, and full-scope metadata', async () => {
    const checks = [
      ['studentType=Advising', 3], ['advisor=unassigned', 1], [`advisor=${historicalAdvisor.id}`, 1],
      ['advisingReason=failedCourses', 1],
      ['pendingRequestType=none', 32],
      ['major=undeclared', 2], ['major=DMET', 1], ['currentSemester=4', 1],
      ['academicStanding=not-available', 2], ['academicStanding=Probation', 1],
      ['academicStanding=Good', 29], ['workflowStatus=not-available', 32],
      ['blockingStep=not-available', 32], ['accountStatus=inactive', 1], ['accountStatus=active', 31],
      ['workflowStatus=Reopened', 0], ['studentType=Normal&advisor=unassigned', 0],
      ['studentType=Normal&major=DMET', 0],
    ];
    for (const [query, expected] of checks) {
      const response = await list(`?${query}`);
      assert.equal(response.status, 200, query);
      assert.equal(response.body.total, expected, query);
    }
    const filtered = (await list('?studentType=Advising&major=undeclared&currentSemester=4&academicStanding=not-available&accountStatus=inactive')).body;
    assert.equal(filtered.total, 1);
    for (const q of ['  ADA [x].*  ', students[0].studentId, students[0].email.toUpperCase(), '[x].*']) {
      assert.equal((await list(`?q=${encodeURIComponent(q)}`)).body.total, 1, q);
    }
    assert.equal((await list('?q=%24ne')).body.total, 0);
    const metadata = (await list('?q=nonexistent&page=99')).body.filterOptions;
    assert.deepEqual(metadata, (await list()).body.filterOptions);
    assert.ok(metadata.advisor.some((o) => o.value === historicalAdvisor.id));
    assert.ok(metadata.advisor.some((o) => o.value === 'unassigned'));
    assert.ok(metadata.major.some((o) => o.value === 'undeclared'));
    assert.equal((await list('?studentType=Advising&advisingReason=undeclaredMajor&major=DMET&advisor=me', advisor)).body.total, 1);
    assert.equal((await list('?advisor=me', advisor)).body.total, 1);
    assert.equal((await list('?advisor=me', coordinator)).status, 400);
    assert.deepEqual((await list('', advisor)).body.filterOptions.advisor.slice(0, 2).map((o) => o.value), ['', 'me']);
    assert.equal((await list('', coordinator)).body.filterOptions.advisor.some((o) => o.value === 'me'), false);
    assert.equal((await list('?advisingReason=failedCourses&advisingReason=transfer')).status, 400);
    assert.equal((await list('?pendingRequestType=none')).body.total, (await list()).body.total);
  });

  await t.test('Req 50-53: advising member access, my students and advising reason options', async () => {
    assert.equal((await list('', outsideAdvisor)).status, 403);
    assert.equal((await detail(students[1], outsideAdvisor)).status, 403);
    assert.equal((await list('', coordinator)).status, 200);
    assert.equal((await detail(students[1], coordinator)).status, 200);
    assert.equal((await list('', admin)).status, 200);
    assert.equal((await detail(students[1], admin)).status, 200);

    await Student.collection.updateOne({ _id: students[1]._id }, {
      $set: { advisingReasons: ['failedCourses', 'undeclaredMajor'] },
    });
    const advisorOptions = (await list('', advisor)).body.filterOptions;
    const advisingReasons = advisorOptions.advisingReason.filter((option) => option.value);
    assert.deepEqual(advisingReasons.map((option) => option.value), [
      'failedCourses', 'unattendedCourses', 'undeclaredMajor',
    ]);
    assert.deepEqual(advisorOptions.advisor.find((option) => option.value === 'me'), {
      value: 'me', label: 'My assigned students',
    });
    assert.equal((await list('', coordinator)).body.filterOptions.advisor.some(
      (option) => option.value === 'me',
    ), false);
  });

  await t.test('invalid query types, unknown fields, injections, and public detail IDs', async () => {
    for (const query of [
      'q=a&q=b', 'q[$ne]=a', 'advisor[$ne]=a', '$where=true', 'unknown=x', 'page=0',
      'page=1.2', 'page=999999999999999999', 'major=unknown', 'accountStatus=Active',
      'workflowStatus=Unknown', 'currentSemester=-1', 'advisor=bad', 'pendingRequestType=approval',
      'advisingReason=unknown', `q=${'x'.repeat(201)}`,
    ]) assert.equal((await list(`?${query}`)).status, 400, query);
    assert.equal((await request(`/api/students/${students[0].id}`)).status, 400);
    assert.equal((await request('/api/students/64-99999')).status, 404);
    assert.equal((await request(`/api/students/${students[0].studentId}?role=admin`)).status, 400);
  });

  await t.test('the next term to start supplies workflow before teaching begins', async () => {
    const historicalTerm = await AcademicTerm.create(termData('2024/2025', -365 * 86400000));
    const futureTerm = await AcademicTerm.create(termData('2027/2028', 365 * 86400000));
    await StudentSchedule.create([
      { studentId: students[0]._id, termId: historicalTerm._id, status: 'Draft' },
      { studentId: students[0]._id, termId: futureTerm._id, status: 'Processed' },
    ]);
    await StudentSchedule.collection.updateMany({}, { $set: { updatedAt: new Date('2099-01-01') } });
    const response = (await detail(students[0])).body;
    assert.equal(response.term.academicYear, '2027/2028');
    assert.equal(response.student.workflowStatus, 'Processed');
    assert.equal(response.student.lastUpdated, '2099-01-01T00:00:00.000Z');
  });

  await t.test('unique current term derives only supported real workflow and blockers', async () => {
    term = await AcademicTerm.create(termData('2026/2027'));
    let dto = (await detail(students[0])).body;
    assert.deepEqual(dto.term, { id: term.id, season: term.season, academicYear: term.academicYear });
    assert.equal(dto.student.workflowStatus, 'Not Started');
    assert.equal(dto.student.blockingStep, 'Advisor course selection');
    assert.equal((await detail(students[2])).body.student.blockingStep, 'Advisor assignment');
    assert.equal((await detail(students[3])).body.student.workflowStatus, 'Not Assigned');
    await StudentSchedule.create([
      { studentId: students[0]._id, termId: term._id, status: 'Draft' },
      { studentId: students[1]._id, termId: term._id, status: 'Ready for Student Review' },
      { studentId: students[2]._id, termId: term._id, status: 'Processed' },
      { studentId: students[3]._id, termId: term._id, status: 'Draft', templateId: new mongoose.Types.ObjectId() },
      { studentId: students[4]._id, termId: term._id, status: 'Processed' },
      { studentId: students[5]._id, termId: term._id, status: 'Ready for Student Review',
        templateId: new mongoose.Types.ObjectId(), slotIds: [new mongoose.Types.ObjectId()] },
    ]);
    const expected = [
      ['Draft', 'Advisor course selection'], ['Ready for Student Review', 'Student review'],
      ['Processed', 'None'], [null, null], ['Schedule Assigned', 'None'], ['Schedule Assigned', 'None'],
    ];
    for (let i = 0; i < expected.length; i++) {
      dto = (await detail(students[i])).body.student;
      assert.deepEqual([dto.workflowStatus, dto.blockingStep], expected[i]);
    }
    const filtered = await list('?studentType=Advising&workflowStatus=Draft&blockingStep=Advisor%20course%20selection');
    assert.equal(filtered.body.total, 1);
    assert.equal((await list('?blockingStep=None')).body.total, 3);
    assert.equal((await list('?workflowStatus=Schedule%20Assigned')).body.total, 2);
    assert.equal((await list('?workflowStatus=not-available')).body.total, 1);
    assert.ok((await list()).body.filterOptions.blockingStep.some((o) => o.value === 'Student review'));
    const allFilters = new URLSearchParams({
      q: '  ADA [x].*  ', studentType: 'Advising', advisor: historicalAdvisor.id,
      major: 'undeclared', currentSemester: '4', academicStanding: 'not-available',
      workflowStatus: 'Draft', blockingStep: 'Advisor course selection', accountStatus: 'inactive',
    });
    assert.equal((await list(`?${allFilters}`)).body.total, 1);
    assert.equal((await list(`?${allFilters}&page=2`)).body.students.length, 0);
  });

  await t.test('Req 6, 52: workflow events and pending requests drive the status and filters', async () => {
    const requestId = new mongoose.Types.ObjectId();
    const eventTime = new Date('2029-01-01');
    await SlotChangeRequest.collection.insertOne({ _id: requestId, studentId: students[1]._id, termId: term._id, status: 'Pending' });
    await StudentWorkflowEvent.collection.insertMany([
      { studentId: students[1]._id, termId: term._id, scope: 'changeRequest', state: 'Pending', referenceId: String(requestId), createdAt: eventTime },
      { studentId: students[4]._id, termId: term._id, scope: 'swap', state: 'Open', referenceId: 'swap-1', createdAt: eventTime },
    ]);
    await SwapRequest.collection.insertOne({ studentId: students[4]._id, termId: term._id, status: 'Open' });
    const changed = (await detail(students[1], advisor)).body.student;
    assert.deepEqual([changed.workflowStatus, changed.blockingStep], ['Change Request Pending', 'Slot-change decision']);
    assert.equal(changed.lastUpdated, eventTime.toISOString());
    const swapping = (await detail(students[4])).body.student;
    assert.deepEqual([swapping.workflowStatus, swapping.blockingStep], ['Swap Request Open', 'Swap acceptance by a matching student']);
    // Req 52: combined Advisor filters, then cleared
    const combined = '?advisor=me&major=DMET&advisingReason=undeclaredMajor&workflowStatus=Change%20Request%20Pending&pendingRequestType=slotChange';
    assert.deepEqual((await list(combined, advisor)).body.students.map((s) => s.studentId), [students[1].studentId]);
    assert.equal((await list('?pendingRequestType=slotChange', advisor)).body.total, 1);
    assert.equal((await list('?pendingRequestType=none', advisor)).body.total, 2);
    assert.equal((await list('?pendingRequestType=extraHours', advisor)).body.total, 0);
    assert.equal((await list('?pendingRequestType=swap')).body.total, 1);
    assert.equal((await list('?workflowStatus=Swap%20Request%20Open')).body.total, 1);
    assert.equal((await list('?blockingStep=Slot-change%20decision', coordinator)).body.total, 1);
    assert.equal((await list('', advisor)).body.total, 3);
    await StudentWorkflowEvent.collection.insertOne({
      studentId: students[1]._id, termId: term._id, scope: 'changeRequest', state: 'Resolved', referenceId: String(requestId), createdAt: new Date('2029-02-01'),
    });
    await SlotChangeRequest.collection.updateOne({ _id: requestId }, { $set: { status: 'Approved' } });
    assert.equal((await detail(students[1], advisor)).body.student.workflowStatus, 'Ready for Student Review');
    assert.equal((await list('?pendingRequestType=none', advisor)).body.total, 3);
    await StudentWorkflowEvent.collection.insertOne({
      studentId: students[4]._id, termId: term._id, scope: 'swap', state: 'Withdrawn', referenceId: 'swap-1', createdAt: new Date('2029-02-01'),
    });
    await SwapRequest.collection.updateOne({ studentId: students[4]._id }, { $set: { status: 'Withdrawn' } });
    assert.equal((await detail(students[4])).body.student.workflowStatus, 'Swap Withdrawn');
  });

  await t.test('unknown stored schedule states and unassigned normal templates stay unavailable', async () => {
    await StudentSchedule.collection.updateOne({ studentId: students[2]._id, termId: term._id }, {
      $set: { status: 'Pending Approval' },
    });
    const unsupported = (await detail(students[2])).body.student;
    assert.equal(unsupported.workflowStatus, null);
    assert.equal(unsupported.blockingStep, null);
    assert.equal((await list('?workflowStatus=Pending%20Approval')).body.total, 0);
    await StudentSchedule.create({
      studentId: students[6]._id, termId: term._id, status: 'Ready for Student Review',
    });
    assert.equal((await detail(students[6])).body.student.workflowStatus, null);
    await StudentSchedule.create({
      studentId: students[7]._id, termId: term._id, status: 'Ready for Student Review',
      templateId: new mongoose.Types.ObjectId(),
    });
    assert.equal((await detail(students[7])).body.student.workflowStatus, null);
  });

  await t.test('student routes are read-only and do not modify accounts', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      assert.equal((await fetch(`${base}/api/students/${students[0].studentId}`, {
        method, headers: { Cookie: `token=${token(admin)}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: true }),
      })).status, 404);
    }
    assert.equal((await Student.findById(students[0]._id)).isActive, false);
  });

  await t.test('lastUpdated uses latest student/auth update or relevant schedule, never history', async () => {
    const scheduleTime = new Date('2030-01-01');
    await StudentSchedule.collection.updateOne({ studentId: students[0]._id, termId: term._id }, {
      $set: { updatedAt: scheduleTime },
    });
    assert.equal((await detail(students[0])).body.student.lastUpdated, scheduleTime.toISOString());
    const authTime = new Date('2031-01-01');
    await Student.collection.updateOne({ _id: students[0]._id }, { $set: { updatedAt: authTime } });
    assert.equal((await detail(students[0])).body.student.lastUpdated, authTime.toISOString());
    assert.deepEqual((await list('?q=64-10000')).body.students[0], (await detail(students[0])).body.student);
  });

  await t.test('two terms running today use the one that started later', async () => {
    const later = await AcademicTerm.create(termData('2028/2029'));
    const response = (await detail(students[0])).body;
    assert.equal(response.term.id, later.id);
    assert.equal(response.student.workflowStatus, 'Not Started');
    assert.equal(response.student.blockingStep, 'Advisor course selection');
    assert.equal(response.student.lastUpdated, '2031-01-01T00:00:00.000Z');
    assert.equal((await list('?workflowStatus=not-available')).body.total, 0);
  });
});

test('environment loads before auth cookie options and app import does not connect/listen', async () => {
  const script = `
    import { once } from 'node:events';
    const { default: app } = await import('./app.js');
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/auth/logout', {
      method: 'POST',
    });
    const secure = response.headers.get('set-cookie').includes('Secure');
    await new Promise((resolve) => server.close(resolve));
    if (!secure) process.exitCode = 1;
  `;
  await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, NODE_ENV: 'production' },
    timeout: 10000,
  });
});
