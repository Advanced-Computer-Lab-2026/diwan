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
import DeferredCharge from '../models/deferred-charge.js';
import ExtraHoursRequest from '../models/extra-hours-request.js';
import Notification from '../models/notification.js';
import Payment from '../models/payment.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import WalletTransaction from '../models/wallet-transaction.js';

// Req 88, 90-94, 97: advising students settle approved extra-hours requests
test('payment API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('payment_test'));
  const { default: app } = await import('../app.js');
  delete process.env.STRIPE_SECRET_KEY;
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

  await Promise.all([Payment.init(), DeferredCharge.init()]);
  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({ fullName: 'Assigned', email: 'assigned@guc.edu.eg', passwordHash, inAdvisingSystem: true });

  const day = 86400000;
  const makeTerm = (season, deadlineOffset) => AcademicTerm.create({
    season, academicYear: '2026/2027', termStart: new Date(Date.now() + 30 * day), termEnd: new Date(Date.now() + 150 * day),
    teachingStart: new Date(Date.now() + 30 * day), teachingEnd: new Date(Date.now() + 130 * day),
    advisingDeadline: new Date(Date.now() + deadlineOffset * day), swapDeadline: new Date(Date.now() + 20 * day), createdBy: admin._id,
  });
  const term = await makeTerm('Spring', 10);
  const closedTerm = await makeTerm('Winter', -2);
  const course = (code, creditHours) => Course.create({
    code, name: `Course ${code}`, creditHours, type: 'core', studyPlan: [{ major: 'CS', semester: 7 }], offeringSeasons: ['Spring'], createdBy: admin._id,
  });
  const baseCourse = await course('CSEN 100', 20);
  const extra = await course('CSEN 401', 2);

  let n = 0;
  const makeStudent = async (fields = {}) => {
    n += 1;
    const student = await Student.create({
      fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`, passwordHash, studentId: `64-${20000 + n}`,
      studentType: 'Advising', major: 'CS', currentSemester: 7, gpa: 2, advisorId: advisor._id, walletBalance: 5000, ...fields,
    });
    await StudentSchedule.create({ studentId: student._id, termId: term._id, courseIds: [baseCourse._id] });
    return student;
  };
  // An approved request awaiting the student's payment choice: 2 new-course hours at EGP 800 = EGP 1,600
  const approve = (student, termDoc = term) => ExtraHoursRequest.create({
    studentId: student._id, termId: termDoc._id, requestedBy: advisor._id, status: 'Approved', settlementStatus: 'Awaiting Payment Choice',
    courses: [{ courseId: extra._id, creditHours: 2, isRepeated: false, pricePerHour: 800 }], decidedBy: coordinator._id, decidedAt: new Date(),
    history: [{ status: 'Pending', actor: advisor._id }, { status: 'Approved', actor: coordinator._id }, { status: 'Awaiting Payment Choice' }],
  });
  const pay = (student, request, body = { settlementOption: 'Pay Now', method: 'Wallet' }) =>
    call('POST', '/api/payments/me', student, { requestId: String(request._id), ...body });
  const balanceOf = async (student) => (await Student.findById(student._id).lean()).walletBalance;
  const requestOf = (request) => ExtraHoursRequest.findById(request._id).lean();
  const draftOf = async (student) => (await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).lean()).courseIds.map(String);

  await t.test('only the advising student who owns the request can pay it', async () => {
    const owner = await makeStudent();
    const request = await approve(owner);
    assert.equal((await call('GET', '/api/payments/me')).status, 401);
    assert.equal((await call('GET', '/api/payments/me', coordinator)).status, 403);
    assert.equal((await call('GET', '/api/payments/me', advisor)).status, 403);
    const normal = await makeStudent({ studentType: 'Normal', advisorId: null });
    assert.equal((await call('GET', '/api/payments/me', normal)).status, 403);
    assert.equal((await pay(normal, request)).status, 403);
    const other = await makeStudent();
    assert.equal((await pay(other, request)).status, 403);
    assert.equal((await pay(owner, { _id: new mongoose.Types.ObjectId() })).status, 404);
    assert.equal((await pay(owner, request, { settlementOption: 'Pay Now' })).status, 400);
    assert.equal((await pay(owner, request, { settlementOption: 'Next Installment', method: 'Wallet' })).status, 400);
  });

  await t.test('paying from the wallet debits it once and activates the hours and courses', async () => {
    const student = await makeStudent();
    const request = await approve(student);
    const { status, body } = await pay(student, request);
    assert.equal(status, 201);
    assert.equal(body.record.kind, 'Payment');
    assert.equal(body.record.method, 'Wallet');
    assert.equal(body.record.status, 'Paid');
    assert.equal(body.record.amount, 1600);
    assert.match(body.record.reference, /^PAY-[0-9A-F]{10}$/);
    assert.deepEqual(body.record.request.courses.map(({ code, subtotal }) => [code, subtotal]), [['CSEN 401', 1600]]);
    assert.equal(await balanceOf(student), 3400);
    const [transaction] = await WalletTransaction.find({ studentId: student._id }).lean();
    assert.equal(transaction.type, 'debit');
    assert.equal(transaction.amount, 1600);
    assert.equal(transaction.balanceAfter, 3400);
    assert.match(transaction.reference, new RegExp(body.record.reference));
    const updated = await requestOf(request);
    assert.equal(updated.settlementOption, 'Pay Now');
    assert.equal(updated.settlementStatus, 'Paid');
    assert.equal(updated.history.at(-1).status, 'Paid');
    assert.ok((await draftOf(student)).includes(String(extra._id)));
    assert.ok(await StudentWorkflowEvent.exists({ referenceId: String(request._id), scope: 'paymentChoice', state: 'Resolved' }));
    assert.ok(await Notification.exists({ userId: student._id, message: /Your payment of EGP 1,600.00 by wallet was successful/ }));
    assert.equal((await pay(student, request)).status, 409);
  });

  await t.test('paying also activates courses when the schedule is Ready for Student Review', async () => {
    const student = await makeStudent();
    await StudentSchedule.updateOne(
      { studentId: student._id, termId: term._id },
      { $set: { status: 'Ready for Student Review' } },
    );
    const request = await approve(student);
    const { status } = await pay(student, request);
    assert.equal(status, 201);
    assert.ok((await draftOf(student)).includes(String(extra._id)));
    assert.equal((await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).lean()).status, 'Ready for Student Review');
  });

  await t.test('settling is refused when the schedule is missing or already processed', async () => {
    const student = await makeStudent();
    await StudentSchedule.deleteOne({ studentId: student._id, termId: term._id });
    const missing = await pay(student, await approve(student));
    assert.equal(missing.status, 409);
    assert.match(missing.body.message, /advising schedule/);
    assert.equal(await balanceOf(student), 5000);

    await StudentSchedule.create({ studentId: student._id, termId: term._id, courseIds: [baseCourse._id], status: 'Processed' });
    const processed = await pay(student, await approve(student));
    assert.equal(processed.status, 409);
    assert.match(processed.body.message, /already processed/);
    assert.equal(await balanceOf(student), 5000);
  });

  await t.test('a wallet that cannot cover the amount is refused and nothing changes', async () => {
    const student = await makeStudent({ walletBalance: 1000 });
    const request = await approve(student);
    const { status, body } = await pay(student, request);
    assert.equal(status, 409);
    assert.match(body.message, /less than the amount due/);
    assert.equal(await balanceOf(student), 1000);
    assert.equal(await Payment.countDocuments({ requestId: request._id }), 0);
    assert.equal((await requestOf(request)).settlementStatus, 'Awaiting Payment Choice');
  });

  await t.test('two payments at once: only one succeeds and the wallet is charged once', async () => {
    const student = await makeStudent();
    const request = await approve(student);
    const results = await Promise.all([pay(student, request), pay(student, request), pay(student, request)]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [201, 409, 409]);
    assert.equal(await balanceOf(student), 3400);
    assert.equal(await WalletTransaction.countDocuments({ studentId: student._id }), 1);
    assert.equal(await Payment.countDocuments({ requestId: request._id, status: 'Paid' }), 1);
  });

  await t.test('deferring creates a deferred charge, activates the hours and charges nothing now', async () => {
    const student = await makeStudent();
    const request = await approve(student);
    const { status, body } = await pay(student, request, { settlementOption: 'Next Installment' });
    assert.equal(status, 201);
    assert.equal(body.record.kind, 'Deferred charge');
    assert.equal(body.record.settlementOption, 'Next Installment');
    assert.equal(body.record.status, 'Deferred to Next Installment');
    assert.equal(body.record.method, null);
    assert.deepEqual(body.record.installment, { season: 'Winter', academicYear: '2027/2028' });
    assert.match(body.record.reference, /^DEF-/);
    assert.equal(await balanceOf(student), 5000);
    assert.equal(await WalletTransaction.countDocuments({ studentId: student._id }), 0);
    assert.equal((await requestOf(request)).settlementStatus, 'Deferred to Next Installment');
    assert.ok((await draftOf(student)).includes(String(extra._id)));
    assert.ok(await StudentWorkflowEvent.exists({ referenceId: String(request._id), scope: 'paymentChoice', state: 'Deferred to Next Installment' }));
    assert.ok(await Notification.exists({
      userId: student._id,
      message: /will be added to the .* installment\. Your approved extra hours/,
      link: `/my-payments/${body.record.id}`,
    }));
    assert.ok(await Notification.exists({
      userId: advisor._id,
      message: /added EGP 1,600\.00 for extra hours to the .* installment/,
    }));
    assert.equal((await pay(student, request)).status, 409);

    const raced = await approve(student);
    const defer = () => pay(student, raced, { settlementOption: 'Next Installment' });
    assert.deepEqual((await Promise.all([defer(), defer()])).map(({ status }) => status).sort(), [201, 409]);
    assert.equal(await DeferredCharge.countDocuments({ requestId: raced._id }), 1);
  });

  await t.test('a declined gateway payment can be retried, and a paid one activates the hours', async () => {
    const student = await makeStudent();
    const request = await approve(student);
    const started = await pay(student, request, { settlementOption: 'Pay Now', method: 'Gateway' });
    assert.equal(started.status, 201);
    assert.equal(started.body.record.status, 'Pending');
    const sessionId = started.body.checkoutUrl.split('/').at(-1);
    assert.match(sessionId, /^sim_/);
    const paymentId = started.body.record.id;
    assert.equal((await call('PATCH', `/api/payments/me/${paymentId}/confirm`, student)).status, 409);
    assert.equal((await call('GET', `/api/payments/simulated-gateway/${sessionId}`, await makeStudent())).status, 404);
    assert.equal((await call('GET', `/api/payments/simulated-gateway/${sessionId}`, student)).body.session.amount, 1600);

    assert.equal((await call('PATCH', `/api/payments/simulated-gateway/${sessionId}`, student, { action: 'decline' })).status, 200);
    const declined = await call('PATCH', `/api/payments/me/${paymentId}/confirm`, student);
    assert.equal(declined.body.record.status, 'Failed');
    assert.equal((await requestOf(request)).settlementStatus, 'Failed');
    assert.equal(await balanceOf(student), 5000);
    assert.ok(await Notification.exists({
      userId: student._id,
      message: 'Your payment of EGP 1,600.00 did not go through. You were not charged, and you can try again.',
      link: `/my-payments/${paymentId}`,
    }));

    const retry = await pay(student, request, { settlementOption: 'Pay Now', method: 'Gateway' });
    const retryId = retry.body.record.id;
    await call('PATCH', `/api/payments/simulated-gateway/${retry.body.checkoutUrl.split('/').at(-1)}`, student, { action: 'pay' });
    const [first, second] = await Promise.all([
      call('PATCH', `/api/payments/me/${retryId}/confirm`, student), call('PATCH', `/api/payments/me/${retryId}/confirm`, student),
    ]);
    assert.equal(first.body.record.status, 'Paid');
    assert.equal(second.body.record.status, 'Paid');
    assert.match(first.body.record.gatewayReference, /^SIM-/);
    const paid = await requestOf(request);
    assert.equal(paid.settlementStatus, 'Paid');
    assert.equal(paid.history.filter(({ status }) => status === 'Paid').length, 1);
    assert.equal(await balanceOf(student), 5000);
    assert.ok((await draftOf(student)).includes(String(extra._id)));
  });

  await t.test('a gateway payment for a request already settled another way goes back to the wallet and tells the student', async () => {
    const student = await makeStudent();
    const request = await approve(student);
    const started = await pay(student, request, { settlementOption: 'Pay Now', method: 'Gateway' });
    await call('PATCH', `/api/payments/simulated-gateway/${started.body.checkoutUrl.split('/').at(-1)}`, student, { action: 'pay' });
    await ExtraHoursRequest.updateOne({ _id: request._id }, { $set: { settlementOption: 'Next Installment', settlementStatus: 'Deferred to Next Installment' } });

    const confirmed = await call('PATCH', `/api/payments/me/${started.body.record.id}/confirm`, student);
    assert.equal(confirmed.body.record.status, 'Refunded');
    assert.equal(await balanceOf(student), 6600);
    assert.ok(await Notification.exists({
      userId: student._id,
      message: 'EGP 1,600.00 was refunded to your wallet because your extra-hours request was already settled another way.',
      link: `/my-payments/${started.body.record.id}`,
    }));
  });

  await t.test('a gateway payment that cannot activate courses is refunded to the wallet and tells the student why', async () => {
    const student = await makeStudent();
    const request = await approve(student);
    const started = await pay(student, request, { settlementOption: 'Pay Now', method: 'Gateway' });
    await call('PATCH', `/api/payments/simulated-gateway/${started.body.checkoutUrl.split('/').at(-1)}`, student, { action: 'pay' });
    await StudentSchedule.updateOne(
      { studentId: student._id, termId: term._id },
      { $set: { status: 'Processed' } },
    );

    const confirmed = await call('PATCH', `/api/payments/me/${started.body.record.id}/confirm`, student);
    assert.equal(confirmed.status, 409);
    assert.match(confirmed.body.message, /unprocessed advising schedule|already processed|required before extra hours/i);
    assert.equal((await Payment.findById(started.body.record.id).lean()).status, 'Refunded');
    assert.equal((await requestOf(request)).settlementStatus, 'Awaiting Payment Choice');
    assert.equal(await balanceOf(student), 6600);
    assert.ok(await Notification.exists({
      userId: student._id,
      message: 'EGP 1,600.00 was refunded to your wallet because your advising schedule could not take the courses. Choose how to settle your extra-hours request again.',
      link: `/my-payments/${started.body.record.id}`,
    }));
  });

  await t.test('a cancelled or abandoned gateway checkout leaves the request open for another choice', async () => {
    const student = await makeStudent();
    const request = await approve(student);
    const started = await pay(student, request, { settlementOption: 'Pay Now', method: 'Gateway' });
    const cancelled = await call('PATCH', `/api/payments/me/${started.body.record.id}/cancel`, student);
    assert.equal(cancelled.body.record.status, 'Cancelled');
    assert.equal((await requestOf(request)).settlementStatus, 'Awaiting Payment Choice');

    const abandoned = await pay(student, request, { settlementOption: 'Pay Now', method: 'Gateway' });
    const deferred = await pay(student, request, { settlementOption: 'Next Installment' });
    assert.equal(deferred.status, 201);
    assert.equal((await Payment.findById(abandoned.body.record.id).lean()).status, 'Cancelled');
    const session = abandoned.body.checkoutUrl.split('/').at(-1);
    assert.equal((await call('PATCH', `/api/payments/simulated-gateway/${session}`, student, { action: 'pay' })).status, 409);
  });

  await t.test('settling is refused after the advising deadline day and for probation students', async () => {
    const student = await makeStudent();
    const late = await pay(student, await approve(student, closedTerm));
    assert.equal(late.status, 409);
    assert.match(late.body.message, /advising period/);
    const probation = await makeStudent({ gpa: 3.8 });
    const refused = await pay(probation, await approve(probation));
    assert.equal(refused.status, 409);
    assert.match(refused.body.message, /Probation/);
  });

  await t.test('pending, rejected or unapproved requests cannot be paid', async () => {
    const student = await makeStudent();
    const request = await approve(student);
    await ExtraHoursRequest.updateOne({ _id: request._id }, { $set: { status: 'Rejected', settlementStatus: null } });
    assert.equal((await pay(student, request)).status, 409);
  });

  await t.test('students see their own payment history, receipts and deferral confirmations only', async () => {
    const student = await makeStudent();
    const paid = await pay(student, await approve(student));
    const deferred = await pay(student, await approve(student), { settlementOption: 'Next Installment' });
    const history = await call('GET', '/api/payments/me', student);
    assert.equal(history.status, 200);
    assert.deepEqual(history.body.items.map(({ id }) => id).sort(), [paid.body.record.id, deferred.body.record.id].sort());
    const receipt = await call('GET', `/api/payments/me/${paid.body.record.id}`, student);
    assert.equal(receipt.body.record.method, 'Wallet');
    assert.ok(receipt.body.record.reference);
    const confirmation = await call('GET', `/api/payments/me/${deferred.body.record.id}`, student);
    assert.equal(confirmation.body.record.kind, 'Deferred charge');
    assert.ok(confirmation.body.record.installment);
    assert.equal((await call('GET', `/api/payments/me/${paid.body.record.id}`, await makeStudent())).status, 403);
    assert.equal((await call('GET', `/api/payments/me/${new mongoose.Types.ObjectId()}`, student)).status, 404);
  });
});
