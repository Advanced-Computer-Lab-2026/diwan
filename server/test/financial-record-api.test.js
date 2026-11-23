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
import CourseOffering from '../models/course-offering.js';
import DeferredCharge from '../models/deferred-charge.js';
import ExtraHoursRequest from '../models/extra-hours-request.js';
import Instructor from '../models/instructor.js';
import Notification from '../models/notification.js';
import Payment from '../models/payment.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import WalletTransaction from '../models/wallet-transaction.js';

// Req 98-102, 127: Coordinators and Administrators review, export and reverse extra-hours charges
test('financial record API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('financial_record_test'));
  const { default: app } = await import('../app.js');
  delete process.env.STRIPE_SECRET_KEY;
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = (method, path, actor, body) => fetch(`${base}${path}`, {
    method,
    headers: {
      ...(actor && { Cookie: `token=${jwt.sign({ id: String(actor._id) }, process.env.JWT_SECRET)}` }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    ...(body && { body: JSON.stringify(body) }),
  });
  const call = async (method, path, actor, body) => {
    const response = await send(method, path, actor, body);
    return { status: response.status, body: await response.json() };
  };

  await Promise.all([Payment.init(), DeferredCharge.init()]);
  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({ fullName: 'Assigned', email: 'assigned@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const otherAdvisor = await Advisor.create({ fullName: 'Other', email: 'other@guc.edu.eg', passwordHash, inAdvisingSystem: true });

  const day = 86400000;
  const term = await AcademicTerm.create({
    season: 'Spring', academicYear: '2026/2027', termStart: new Date(Date.now() + 30 * day), termEnd: new Date(Date.now() + 150 * day),
    teachingStart: new Date(Date.now() + 30 * day), teachingEnd: new Date(Date.now() + 130 * day),
    advisingDeadline: new Date(Date.now() + 10 * day), swapDeadline: new Date(Date.now() + 20 * day), createdBy: admin._id,
  });
  const extra = await Course.create({
    code: 'CSEN 401', name: 'Programming Lab', creditHours: 2, type: 'core', studyPlan: [{ major: 'CS', semester: 7 }], offeringSeasons: ['Spring'], createdBy: admin._id,
  });
  const instructor = await Instructor.create({ fullName: 'Dr. Test', email: 'instructor@guc.edu.eg' });
  const offering = await CourseOffering.create({
    courseId: extra._id, termId: term._id, instructorIds: [instructor._id], eligibleGroups: [{ major: 'CS', semester: 7 }], isPublished: true, createdBy: admin._id,
  });

  let n = 0;
  const makeStudent = async (fields = {}) => {
    n += 1;
    const student = await Student.create({
      fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`, passwordHash, studentId: `64-${30000 + n}`,
      studentType: 'Advising', major: 'CS', currentSemester: 7, gpa: 2, advisorId: advisor._id, walletBalance: 5000, ...fields,
    });
    await StudentSchedule.create({ studentId: student._id, termId: term._id, courseIds: [] });
    return student;
  };
  const approve = (student) => ExtraHoursRequest.create({
    studentId: student._id, termId: term._id, requestedBy: advisor._id, status: 'Approved', settlementStatus: 'Awaiting Payment Choice',
    courses: [{ courseId: extra._id, creditHours: 2, isRepeated: false, pricePerHour: 800 }], decidedBy: coordinator._id, decidedAt: new Date(),
    history: [{ status: 'Approved', actor: coordinator._id }, { status: 'Awaiting Payment Choice' }],
  });
  // Settled through the student's own API, so the records are the real thing
  const settle = async (student, body) => {
    const request = await approve(student);
    const { body: result } = await call('POST', '/api/payments/me', student, { requestId: String(request._id), ...body });
    return { request, record: result.record };
  };
  const walletPay = (student) => settle(student, { settlementOption: 'Pay Now', method: 'Wallet' });
  const defer = (student) => settle(student, { settlementOption: 'Next Installment' });
  const askReversal = (request, actor = advisor, note = 'The student dropped the course.') =>
    call('POST', '/api/financial-records/reversal-requests', actor, { requestId: String(request._id), note });
  const reverse = (record, actor = coordinator, responseNote = 'Done.') =>
    call('PATCH', `/api/financial-records/${record.id}/reversal`, actor, { responseNote });

  const sara = await makeStudent({ fullName: 'Sara Ali' });
  const paid = await walletPay(sara);
  const omar = await makeStudent({ fullName: 'Omar Said' });
  const deferred = await defer(omar);
  const failedStudent = await makeStudent();
  const failedRequest = await approve(failedStudent);
  const failedStart = await call('POST', '/api/payments/me', failedStudent, { requestId: String(failedRequest._id), settlementOption: 'Pay Now', method: 'Gateway' });
  await call('PATCH', `/api/payments/simulated-gateway/${failedStart.body.checkoutUrl.split('/').at(-1)}`, failedStudent, { action: 'decline' });
  await call('PATCH', `/api/payments/me/${failedStart.body.record.id}/confirm`, failedStudent);

  await t.test('only Coordinators and Administrators see the financial records', async () => {
    assert.equal((await call('GET', '/api/financial-records')).status, 401);
    assert.equal((await call('GET', '/api/financial-records', sara)).status, 403);
    assert.equal((await call('GET', '/api/financial-records', advisor)).status, 403);
    const list = await call('GET', '/api/financial-records', coordinator);
    assert.equal(list.status, 200);
    assert.equal(list.body.total, 3);
    assert.equal(list.body.pageSize, 25);
    assert.equal((await call('GET', '/api/financial-records', admin)).body.total, 3);
    const record = list.body.items.find(({ id }) => id === paid.record.id);
    assert.deepEqual(
      [record.student.studentId, record.request.id, record.amount, record.settlementOption, record.status],
      [sara.studentId, String(paid.request._id), 1600, 'Pay Now', 'Paid'],
    );
    assert.ok(record.reference && record.date);
    assert.equal(record.student.walletBalance, undefined);
  });

  await t.test('search by student ID, request ID or reference and filter by option, status and date', async () => {
    const ids = async (query) => (await call('GET', `/api/financial-records?${query}`, coordinator)).body.items.map(({ id }) => id);
    assert.deepEqual(await ids(`q=${sara.studentId}`), [paid.record.id]);
    assert.deepEqual(await ids(`q=${paid.request._id}`), [paid.record.id]);
    assert.deepEqual(await ids(`q=${deferred.record.reference.toLowerCase()}`), [deferred.record.id]);
    assert.deepEqual(await ids('settlementOption=Next%20Installment'), [deferred.record.id]);
    assert.deepEqual(await ids('status=Failed'), [failedStart.body.record.id]);
    assert.deepEqual(await ids('status=Paid&settlementOption=Next%20Installment'), []);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
    assert.equal((await ids(`from=${today}&to=${today}`)).length, 3);
    assert.deepEqual(await ids('from=2999-01-01'), []);
    assert.equal((await call('GET', '/api/financial-records?status=Approved', coordinator)).status, 400);
    assert.equal((await call('GET', '/api/financial-records?from=yesterday', coordinator)).status, 400);
  });

  await t.test('the filtered records export as CSV', async () => {
    const response = await send('GET', '/api/financial-records/export?settlementOption=Pay%20Now', coordinator);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/csv/);
    assert.match(response.headers.get('content-disposition'), /attachment; filename="diwan-financial-records-/);
    const lines = (await response.text()).split('\r\n');
    assert.equal(lines.length, 3);
    assert.match(lines[0], /^Reference,Record type,Student ID/);
    assert.equal((await send('GET', '/api/financial-records/export', advisor)).status, 403);
  });

  await t.test('a record opens with its details', async () => {
    const { status, body } = await call('GET', `/api/financial-records/${deferred.record.id}`, admin);
    assert.equal(status, 200);
    assert.equal(body.record.kind, 'Deferred charge');
    assert.deepEqual(body.record.installment, { season: 'Winter', academicYear: '2027/2028' });
    assert.equal(body.record.canReverse, false);
    assert.equal((await call('GET', `/api/financial-records/${new mongoose.Types.ObjectId()}`, coordinator)).status, 404);
  });

  await t.test("only the student's Advisor can ask for a reversal, once, of a live charge", async () => {
    assert.equal((await askReversal(paid.request, coordinator)).status, 403);
    assert.equal((await askReversal(paid.request, otherAdvisor)).status, 403);
    assert.equal((await askReversal({ _id: new mongoose.Types.ObjectId() })).status, 404);
    assert.equal((await askReversal(failedRequest)).status, 409);
    assert.equal((await call('POST', '/api/financial-records/reversal-requests', advisor, { requestId: String(paid.request._id) })).status, 400);
    const asked = await askReversal(paid.request);
    assert.equal(asked.status, 201);
    assert.equal(asked.body.record.canReverse, true);
    assert.equal(asked.body.record.reversal.requestedBy, 'Assigned');
    assert.equal((await askReversal(paid.request)).status, 409);
    assert.ok(await Notification.exists({ userId: coordinator._id, message: /A refund of EGP 1,600.00/ }));
    const onRequest = await call('GET', `/api/financial-records/requests/${paid.request._id}`, advisor);
    assert.equal(onRequest.body.items[0].canReverse, true);
    assert.equal((await call('GET', `/api/financial-records/requests/${paid.request._id}`, otherAdvisor)).status, 403);
  });

  await t.test('a refund credits the wallet once, removes the courses and releases their seats', async () => {
    const student = await makeStudent();
    const { request, record } = await walletPay(student);
    const slot = await Slot.create({
      offeringId: offering._id, type: 'Lecture', groupNumber: 1, maxCapacity: 30, assignedCount: 1,
      sessions: [{ day: 'Sunday', startTime: '08:30', endTime: '10:00', room: 'C7.01' }],
    });
    await StudentSchedule.updateOne({ studentId: student._id, termId: term._id }, { $push: { slotIds: slot._id } });
    assert.equal((await reverse(record)).status, 409);
    await askReversal(request);

    const results = await Promise.all([reverse(record), reverse(record, admin)]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
    const done = results.find(({ status }) => status === 200).body.record;
    assert.equal(done.status, 'Refunded');
    assert.ok(done.reversal.decidedAt);
    assert.equal((await Student.findById(student._id).lean()).walletBalance, 5000);
    const credits = await WalletTransaction.find({ studentId: student._id, type: 'credit' }).lean();
    assert.equal(credits.length, 1);
    assert.equal(credits[0].balanceAfter, 5000);
    const updated = await ExtraHoursRequest.findById(request._id).lean();
    assert.equal(updated.settlementStatus, 'Refunded');
    assert.equal(updated.history.at(-1).status, 'Refunded');
    const schedule = await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).lean();
    assert.deepEqual([schedule.courseIds, schedule.slotIds], [[], []]);
    assert.equal((await Slot.findById(slot._id).lean()).assignedCount, 0);
    assert.ok(await StudentWorkflowEvent.exists({ referenceId: String(request._id), scope: 'paymentChoice', state: 'Resolved' }));
    assert.ok(await Notification.exists({ userId: student._id, message: /refunded to your wallet/ }));
    assert.equal((await askReversal(request)).status, 409);
  });

  await t.test('cancelling a deferred charge removes it without crediting the wallet', async () => {
    await askReversal(deferred.request);
    assert.ok(await Notification.exists({ userId: coordinator._id, message: /Cancelling the deferred charge of EGP/ }));
    const { status, body } = await reverse(deferred.record, admin);
    assert.equal(status, 200);
    assert.equal(body.record.status, 'Cancelled');
    assert.equal((await Student.findById(omar._id).lean()).walletBalance, 5000);
    assert.equal(await WalletTransaction.countDocuments({ studentId: omar._id }), 0);
    assert.equal((await ExtraHoursRequest.findById(deferred.request._id).lean()).settlementStatus, 'Cancelled');
    assert.ok(await Notification.exists({
      userId: omar._id,
      message: /The deferred charge of EGP .* was removed from your next installment/,
      link: `/my-payments/${deferred.record.id}`,
    }));
    assert.equal((await reverse(deferred.record)).status, 409);
  });

  await t.test('a processed schedule must be reopened before its charge is reversed', async () => {
    const student = await makeStudent();
    const { request, record } = await walletPay(student);
    await askReversal(request);
    await StudentSchedule.updateOne({ studentId: student._id, termId: term._id }, { $set: { status: 'Processed' } });
    const { status, body } = await reverse(record);
    assert.equal(status, 409);
    assert.match(body.message, /Reopen/);
    assert.equal((await Payment.findById(record.id).lean()).status, 'Paid');
    assert.equal((await call('PATCH', `/api/financial-records/${record.id}/reversal`, advisor, {})).status, 403);
  });
});
