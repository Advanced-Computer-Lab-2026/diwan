import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import AcademicTerm from '../models/academic-term.js';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Course from '../models/course.js';
import ExtraHoursRequest from '../models/extra-hours-request.js';
import ExitExamRequest from '../models/exit-exam-request.js';
import GraduationPlan from '../models/graduation-plan.js';
import MandatoryCourseRemoval from '../models/mandatory-course-removal.js';
import SlotChangeRequest from '../models/slot-change-request.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import SwapRequest from '../models/swap-request.js';

// Req 122: system-derived pending-work dashboard
test('workflow dashboard API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('workflow_dashboard_test'));
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, actor) => {
    const response = await fetch(`${base}${path}`, {
      headers: actor ? {
        Cookie: `token=${jwt.sign({ id: String(actor._id) }, process.env.JWT_SECRET)}`,
      } : {},
    });
    return { status: response.status, body: await response.json() };
  };

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({
    fullName: 'Rania Fouad', email: 'rania@guc.edu.eg', passwordHash, inAdvisingSystem: true,
  });
  const removed = await Advisor.create({
    fullName: 'Removed Advisor', email: 'removed@guc.edu.eg', passwordHash, inAdvisingSystem: false,
  });
  const normalNoSchedule = await Student.create({
    fullName: 'Normal No Schedule', email: 'normal1@student.guc.edu.eg', passwordHash,
    studentId: '67-10001', studentType: 'Normal', major: 'CS', currentSemester: 3,
  });
  const normalAssigned = await Student.create({
    fullName: 'Normal Assigned', email: 'normal2@student.guc.edu.eg', passwordHash,
    studentId: '67-10002', studentType: 'Normal', major: 'CS', currentSemester: 3,
  });
  const notStarted = await Student.create({
    fullName: 'Not Started', email: 'advising1@student.guc.edu.eg', passwordHash,
    studentId: '64-10001', studentType: 'Advising', major: 'CS', currentSemester: 5,
    advisorId: advisor._id,
  });
  const draft = await Student.create({
    fullName: 'Draft Student', email: 'advising2@student.guc.edu.eg', passwordHash,
    studentId: '64-10002', studentType: 'Advising', major: 'CS', currentSemester: 5,
    advisorId: advisor._id,
  });
  const ready = await Student.create({
    fullName: 'Ready Student', email: 'advising3@student.guc.edu.eg', passwordHash,
    studentId: '64-10003', studentType: 'Advising', major: 'CS', currentSemester: 5,
  });
  const reopened = await Student.create({
    fullName: 'Reopened Student', email: 'advising4@student.guc.edu.eg', passwordHash,
    studentId: '64-10004', studentType: 'Advising', major: 'CS', currentSemester: 5,
    advisorId: advisor._id,
  });
  const processed = await Student.create({
    fullName: 'Processed Student', email: 'advising5@student.guc.edu.eg', passwordHash,
    studentId: '64-10005', studentType: 'Advising', major: 'DMET', currentSemester: 5,
  });
  const student = await Student.create({
    fullName: 'Advising Student', email: 'advising6@student.guc.edu.eg', passwordHash,
    studentId: '64-10006', studentType: 'Advising', major: 'CS', currentSemester: 5,
    advisorId: advisor._id,
  });
  await Student.create(Array.from({ length: 20 }, (_, index) => ({
    fullName: `Page Student ${String(index + 1).padStart(2, '0')}`,
    email: `page${index + 1}@student.guc.edu.eg`,
    passwordHash,
    studentId: `64-${20000 + index}`,
    studentType: 'Normal',
    major: 'CS',
    currentSemester: 3,
  })));
  await Student.create({
    fullName: 'Zz Literal Search',
    email: 'literal@student.guc.edu.eg',
    passwordHash,
    studentId: '64-99999',
    studentType: 'Advising',
    major: 'CS',
    currentSemester: 5,
  });

  const term = await AcademicTerm.create({
    season: 'Spring',
    academicYear: '2026/2027',
    termStart: new Date(Date.now() - 86400000),
    termEnd: new Date(Date.now() + 120 * 86400000),
    teachingStart: new Date(Date.now() - 86400000),
    teachingEnd: new Date(Date.now() + 100 * 86400000),
    advisingDeadline: new Date(Date.now() + 10 * 86400000),
    swapDeadline: new Date(Date.now() + 20 * 86400000),
    createdBy: admin._id,
  });

  await StudentSchedule.create([
    { studentId: normalAssigned._id, termId: term._id, status: 'Processed' },
    { studentId: draft._id, termId: term._id, status: 'Draft' },
    { studentId: ready._id, termId: term._id, status: 'Ready for Student Review' },
    { studentId: reopened._id, termId: term._id, status: 'Draft' },
    { studentId: processed._id, termId: term._id, status: 'Processed' },
  ]);
  await StudentWorkflowEvent.create({
    studentId: reopened._id,
    termId: term._id,
    scope: 'scheduleLifecycle',
    state: 'Reopened',
  });

  const templateId = new mongoose.Types.ObjectId();
  // Each request also gets the workflow event the real endpoint writes (the status is derived from events)
  const event = (studentDoc, scope, state, referenceId) => StudentWorkflowEvent.create({
    studentId: studentDoc._id, termId: term._id, scope, state, referenceId: String(referenceId),
  });
  const swap = await SwapRequest.create({
    studentId: normalAssigned._id,
    termId: term._id,
    currentTemplateId: templateId,
    desiredTemplateIds: [new mongoose.Types.ObjectId()],
    status: 'Open',
  });
  await event(normalAssigned, 'swap', 'Open', swap._id);

  const course = await Course.create({
    code: 'CSEN 122',
    name: 'Dashboard Course',
    creditHours: 3,
    type: 'core',
    studyPlan: [{ major: 'CS', semester: 5 }],
    offeringSeasons: ['Spring'],
    createdBy: admin._id,
  });
  const slotChange = await SlotChangeRequest.create({
    studentId: student._id,
    termId: term._id,
    currentSlotId: new mongoose.Types.ObjectId(),
    status: 'Pending',
  });
  await event(student, 'changeRequest', 'Pending', slotChange._id);
  const extraHours = await ExtraHoursRequest.create({
    studentId: student._id,
    termId: term._id,
    requestedBy: advisor._id,
    courses: [{ courseId: course._id, creditHours: 3, isRepeated: false, pricePerHour: 800 }],
    status: 'Pending',
  });
  await event(student, 'approval', 'Pending', extraHours._id);
  const removal = await MandatoryCourseRemoval.create({
    studentId: draft._id,
    termId: term._id,
    courseId: course._id,
    requestedBy: advisor._id,
    reason: 'First-makeup eligibility',
    note: 'Needs review',
    status: 'Pending',
  });
  await event(draft, 'approval', 'Pending', removal._id);
  const exitExam = await ExitExamRequest.create({
    studentId: draft._id,
    courseId: course._id,
    requestedBy: advisor._id,
    reason: 'Course is only offered in an unsuitable term',
    status: 'Pending',
  });
  const gradPlan = await GraduationPlan.create({
    studentId: draft._id,
    createdBy: advisor._id,
    entries: [],
    status: 'Submitted',
    submittedAt: new Date(),
  });

  await t.test('only the Coordinator is allowed', async () => {
    assert.equal((await call('/api/workflow-dashboard', coordinator)).status, 200);
    assert.equal((await call('/api/workflow-dashboard', admin)).status, 403);
    assert.equal((await call('/api/workflow-dashboard', advisor)).status, 403);
    assert.equal((await call('/api/workflow-dashboard', removed)).status, 403);
    assert.equal((await call('/api/workflow-dashboard', normalNoSchedule)).status, 403);
    assert.equal((await call('/api/workflow-dashboard')).status, 401);
  });

  await t.test('shows derived states and awaiting requests with unpaged groups', async () => {
    const firstPage = await call('/api/workflow-dashboard?page=1', coordinator);
    const secondPage = await call('/api/workflow-dashboard?page=2', coordinator);
    const result = firstPage;
    assert.equal(result.status, 200);
    assert.equal(result.body.pageSize, 25);
    const byId = new Map([...result.body.items, ...secondPage.body.items].map((row) => [row.studentId, row]));
    assert.equal(byId.get(normalNoSchedule.studentId).workflowStatus, 'Not Assigned');
    assert.equal(byId.get(normalAssigned.studentId).workflowStatus, 'Swap Request Open');
    assert.equal(byId.get(notStarted.studentId).workflowStatus, 'Not Started');
    assert.equal(byId.get(draft.studentId).workflowStatus, 'Pending Approval');
    assert.equal(byId.get(ready.studentId).workflowStatus, 'Ready for Student Review');
    assert.equal(byId.get(reopened.studentId).workflowStatus, 'Reopened');
    assert.equal(byId.get(processed.studentId).workflowStatus, 'Processed');
    assert.equal(byId.get(normalAssigned.studentId).awaiting.find((item) => item.type === 'Swap').id, undefined);
    for (const [owner, type, record] of [
      [student, 'Slot change', slotChange], [student, 'Extra-hours approval', extraHours],
      [draft, 'Mandatory-course removal', removal], [draft, 'Exit exam', exitExam], [draft, 'Graduation plan', gradPlan],
    ]) {
      assert.equal(byId.get(owner.studentId).awaiting.find((item) => item.type === type).id, String(record._id));
    }
    assert.ok(result.body.groups.studentType.some((group) => group.key === 'Normal'));
    assert.ok(result.body.groups.requestType.some((group) => group.key === 'Swap'));
    assert.ok(result.body.groups.advisor.some((group) => group.key === 'Rania Fouad'));
    assert.ok(result.body.groups.advisor.some((group) => group.key === 'Unassigned'));
  });

  await t.test('payment choice and pagination are represented', async () => {
    const paymentChoice = await ExtraHoursRequest.create({
      studentId: ready._id,
      termId: term._id,
      requestedBy: advisor._id,
      courses: [{ courseId: course._id, creditHours: 3, isRepeated: false, pricePerHour: 800 }],
      status: 'Approved',
      settlementStatus: 'Awaiting Payment Choice',
      decidedAt: new Date(),
    });
    await StudentWorkflowEvent.create({
      studentId: ready._id,
      termId: term._id,
      scope: 'paymentChoice',
      state: 'Awaiting Payment Choice',
      referenceId: new mongoose.Types.ObjectId().toString(),
    });
    const result = await call('/api/workflow-dashboard?q=Ready%20Student&page=1', coordinator);
    const readyRow = result.body.items.find((row) => row.studentId === ready.studentId);
    assert.equal(readyRow.workflowStatus, 'Awaiting Payment Choice');
    assert.equal(readyRow.awaiting.find((item) => item.type === 'Extra-hours payment').id, String(paymentChoice._id));
    await ExtraHoursRequest.updateOne({ _id: paymentChoice._id }, { $set: { settlementStatus: 'Failed' } });
    const retry = await call('/api/workflow-dashboard?q=Ready%20Student', coordinator);
    assert.equal(retry.body.items[0].awaiting.find((item) => item.id === String(paymentChoice._id)).status, 'Failed');

  });

  await t.test('search and filters apply to every computed row before paging and grouping', async () => {
    const pageTwo = await call('/api/workflow-dashboard?page=2', coordinator);
    assert.ok(pageTwo.body.items.some((row) => row.studentId === '64-99999'));
    const search = await call('/api/workflow-dashboard?q=zz%20literal&status=Not%20Started&requestType=&page=1', coordinator);
    assert.equal(search.status, 200);
    assert.equal(search.body.total, 1);
    assert.equal(search.body.items.length, 1);
    assert.equal(search.body.items[0].studentId, '64-99999');
    assert.equal(search.body.totals.students, 1);
    assert.equal(search.body.groups.requestType.length, 0);

    const status = await call('/api/workflow-dashboard?status=Pending%20Approval&page=1', coordinator);
    assert.equal(status.status, 200);
    assert.ok(status.body.items.every((row) => row.workflowStatus === 'Pending Approval'));
    assert.ok(status.body.totals.students > 0);

    const requestType = await call('/api/workflow-dashboard?requestType=Graduation%20plan&page=1', coordinator);
    assert.equal(requestType.status, 200);
    assert.ok(requestType.body.items.every((row) =>
      row.awaiting.some((item) => item.type === 'Graduation plan')
    ));
    assert.ok(requestType.body.groups.requestType.some((group) => group.key === 'Graduation plan'));
  });

  await t.test('Req 122: opens on the running term and shows another term the Coordinator picks', async () => {
    const running = await call('/api/workflow-dashboard?page=1', coordinator);
    assert.equal(running.body.term.id, String(term._id));
    // The next term's schedules are prepared before it starts, so it can already have work
    const next = await AcademicTerm.create({
      season: 'Summer', academicYear: '2026/2027',
      termStart: new Date(Date.now() + 130 * 86400000), termEnd: new Date(Date.now() + 190 * 86400000),
      teachingStart: new Date(Date.now() + 130 * 86400000), teachingEnd: new Date(Date.now() + 180 * 86400000),
      advisingDeadline: new Date(Date.now() + 5 * 86400000), swapDeadline: new Date(Date.now() + 140 * 86400000),
      createdBy: admin._id,
    });
    await StudentSchedule.create({ studentId: processed._id, termId: next._id, status: 'Draft' });
    assert.deepEqual(running.body.terms.map(({ id }) => id).includes(String(term._id)), true);

    const picked = await call(`/api/workflow-dashboard?termId=${next._id}&page=1`, coordinator);
    assert.equal(picked.status, 200);
    assert.equal(picked.body.term.id, String(next._id));
    assert.deepEqual(picked.body.terms.map(({ season }) => season), ['Spring', 'Summer']);
    const statusOf = (body, studentId) => body.items.find((row) => row.studentId === studentId)?.workflowStatus;
    // Processed in the running term, a Draft in the picked term; the normal student has no group there yet
    assert.equal(statusOf((await call(`/api/workflow-dashboard?q=${processed.studentId}`, coordinator)).body, processed.studentId), 'Processed');
    assert.equal(statusOf((await call(`/api/workflow-dashboard?termId=${next._id}&q=${processed.studentId}`, coordinator)).body, processed.studentId), 'Draft');
    assert.equal(statusOf((await call(`/api/workflow-dashboard?termId=${next._id}&q=${normalAssigned.studentId}`, coordinator)).body, normalAssigned.studentId), 'Not Assigned');

    assert.equal((await call(`/api/workflow-dashboard?termId=${new mongoose.Types.ObjectId()}`, coordinator)).status, 404);
    assert.equal((await call('/api/workflow-dashboard?termId=not-a-term', coordinator)).status, 400);
    await StudentSchedule.deleteMany({ termId: next._id });
    await AcademicTerm.deleteOne({ _id: next._id });
  });

  await t.test('Req 122: each status matches the student list, which uses the same derivation', async () => {
    const dashboard = await call('/api/workflow-dashboard?page=1', coordinator);
    const list = await call('/api/students?page=1', coordinator);
    const listStatus = new Map((list.body.items ?? list.body.students ?? []).map((row) => [row.studentId, row.workflowStatus]));
    assert.ok(listStatus.size > 0);
    for (const row of dashboard.body.items) {
      if (listStatus.has(row.studentId)) assert.equal(row.workflowStatus, listStatus.get(row.studentId), row.studentId);
    }
  });
});
