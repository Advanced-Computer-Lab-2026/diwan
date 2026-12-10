import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Notification from '../models/notification.js';
import OfficeHour from '../models/office-hour.js';
import Student from '../models/student.js';

const HOUR = 60 * 60 * 1000;
const cairoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });

// Sprint 3 advisor office hours: advisors publish slots, their advising students book them 12 hours ahead
test('office hour API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('office_hour_test'));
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
  const getMine = (actor) => call('GET', '/api/office-hours/me', actor);
  const book = (actor, id) => call('PATCH', `/api/office-hours/me/${id}/book`, actor);
  const cancel = (actor, id) => call('PATCH', `/api/office-hours/me/${id}/cancel`, actor);

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const rania = await Advisor.create({ fullName: 'Rania Fouad', email: 'rania@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const sherif = await Advisor.create({ fullName: 'Sherif Galal', email: 'sherif@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const removed = await Advisor.create({ fullName: 'Heba Lotfy', email: 'heba@guc.edu.eg', passwordHash, inAdvisingSystem: false });
  let next = 0;
  const makeStudent = (extra) => {
    next += 1;
    return Student.create({
      fullName: `Student ${next}`, email: `student${next}@student.guc.edu.eg`, passwordHash, studentId: `64-${10000 + next}`,
      studentType: 'Advising', major: 'CS', currentSemester: 5, advisingReasons: ['failedCourses'], advisorId: rania._id, ...extra,
    });
  };
  // A slot starting `hours` from now, inserted directly so tests control the exact time
  const slot = (advisor, hours, extra) => OfficeHour.create({
    advisorId: advisor._id, startsAt: new Date(Date.now() + hours * HOUR), endsAt: new Date(Date.now() + (hours + 0.5) * HOUR),
    location: 'C7.201', ...extra,
  });
  const id = (doc) => String(doc._id);
  const inDays = (days) => cairoDay.format(new Date(Date.now() + days * 24 * HOUR));

  await t.test('logged-out users and the wrong roles are refused', async () => {
    const student = await makeStudent();
    const normal = await makeStudent({ studentType: 'Normal', advisingReasons: [], advisorId: null });
    const someSlot = await slot(rania, 48);
    assert.equal((await getMine(null)).status, 401);
    assert.equal((await call('GET', '/api/office-hours', null)).status, 401);
    for (const actor of [admin, coordinator, rania]) assert.equal((await getMine(actor)).status, 403);
    assert.equal((await getMine(normal)).status, 403);
    assert.equal((await book(normal, id(someSlot))).status, 403);
    for (const actor of [admin, coordinator, student, removed]) {
      assert.equal((await call('GET', '/api/office-hours', actor)).status, 403);
      assert.equal((await call('POST', '/api/office-hours', actor, { date: inDays(3), startTime: '10:00', endTime: '10:30', location: 'C7' })).status, 403);
    }
  });

  await t.test('an advisor publishes a slot in Cairo time', async () => {
    const date = inDays(5);
    const { status, body } = await call('POST', '/api/office-hours', sherif, { date, startTime: '10:00', endTime: '10:30', location: 'C7.201' });
    assert.equal(status, 201);
    assert.equal(body.officeHour.status, 'Free');
    assert.equal(body.officeHour.bookedBy, null);
    const startsAt = new Date(body.officeHour.startsAt);
    assert.equal(cairoDay.format(startsAt), date);
    assert.equal(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Africa/Cairo' }).format(startsAt), '10:00');
    assert.equal(new Date(body.officeHour.endsAt) - startsAt, 30 * 60000);
  });

  await t.test('invalid, past and overlapping slots are refused', async () => {
    const date = inDays(6);
    const post = (body) => call('POST', '/api/office-hours', sherif, { date, startTime: '12:00', endTime: '12:30', location: 'C7.201', ...body });
    assert.equal((await post({ startTime: '25:00' })).status, 400);
    assert.equal((await post({ location: '' })).status, 400);
    assert.equal((await post({ date: 'tomorrow' })).status, 400);
    const backwards = await post({ endTime: '11:00' });
    assert.equal(backwards.status, 400);
    assert.match(backwards.body.message, /end time must be after/);
    assert.match((await post({ endTime: '16:00' })).body.message, /at most 3 hours/);
    assert.match((await post({ date: inDays(-2) })).body.message, /start in the future/);
    assert.equal((await post({})).status, 201);
    const overlap = await post({ startTime: '12:15', endTime: '13:00' });
    assert.equal(overlap.status, 409);
    assert.match(overlap.body.message, /overlaps/);
    // Back-to-back is fine, and another advisor can use the same time
    assert.equal((await post({ startTime: '12:30', endTime: '13:00' })).status, 201);
    assert.equal((await call('POST', '/api/office-hours', rania, { date, startTime: '12:00', endTime: '12:30', location: 'C7.202' })).status, 201);
  });

  await t.test('a student sees only their own advisor\'s free upcoming slots, with the 12-hour rule', async () => {
    const student = await makeStudent();
    const other = await makeStudent();
    const open = await slot(rania, 30);
    const soon = await slot(rania, 6);
    await slot(rania, -5);
    await slot(rania, 40, { bookedBy: other._id, bookedAt: new Date() });
    const others = await slot(sherif, 30.75);

    const { status, body } = await getMine(student);
    assert.equal(status, 200);
    assert.deepEqual(body.advisor, { fullName: 'Rania Fouad', email: 'rania@guc.edu.eg' });
    assert.equal(body.noticeHours, 12);
    assert.equal(body.booking, null);
    const ids = body.items.map((item) => item.id);
    assert.ok(ids.includes(id(open)) && ids.includes(id(soon)));
    assert.ok(!ids.includes(id(others)));
    assert.ok(body.items.every((item) => !('bookedBy' in item)));
    const openItem = body.items.find((item) => item.id === id(open));
    assert.equal(openItem.bookable, true);
    assert.equal(new Date(openItem.bookingClosesAt).getTime(), open.startsAt.getTime() - 12 * HOUR);
    const soonItem = body.items.find((item) => item.id === id(soon));
    assert.equal(soonItem.bookable, false);
    assert.match(soonItem.unavailableReason, /at least 12 hours before/);
    await OfficeHour.deleteMany({ _id: { $in: [open._id, soon._id, others._id] } });
  });

  await t.test('booking is instant, tells the advisor, and only one upcoming booking is allowed', async () => {
    const student = await makeStudent();
    const first = await slot(rania, 50);
    const second = await slot(rania, 75);
    const booked = await book(student, id(first));
    assert.equal(booked.status, 200);
    assert.equal(booked.body.booking.id, id(first));
    assert.equal(String((await OfficeHour.findById(first._id).lean()).bookedBy), id(student));

    const notice = await Notification.findOne({ userId: rania._id }).sort({ createdAt: -1 }).lean();
    assert.match(notice.message, new RegExp(`^${student.fullName} \\(${student.studentId}\\) booked your office hour on .* \\(C7\\.201\\)\\.$`));
    assert.equal(notice.link, '/office-hours');

    const mine = (await getMine(student)).body;
    assert.equal(mine.booking.id, id(first));
    assert.equal(mine.booking.canCancel, true);
    assert.ok(!mine.items.some((item) => item.id === id(first)));
    assert.match(mine.items.find((item) => item.id === id(second)).unavailableReason, /already have an upcoming office hour/);
    const again = await book(student, id(second));
    assert.equal(again.status, 409);
    assert.match(again.body.message, /already have an upcoming office hour/);

    // The advisor sees who booked it
    const list = await call('GET', '/api/office-hours', rania);
    const row = list.body.items.find((item) => item.id === id(first));
    assert.equal(row.status, 'Booked');
    assert.deepEqual(row.bookedBy, { studentId: student.studentId, fullName: student.fullName, email: student.email });
    await OfficeHour.deleteMany({ _id: { $in: [first._id, second._id] } });
  });

  await t.test('a slot starting within 12 hours or of another advisor cannot be booked', async () => {
    const student = await makeStudent();
    const soon = await slot(rania, 11.9);
    const tooSoon = await book(student, id(soon));
    assert.equal(tooSoon.status, 409);
    assert.match(tooSoon.body.message, /at least 12 hours before/);
    assert.equal((await book(student, id(await slot(sherif, 80)))).status, 404);
    assert.equal((await book(student, String(new mongoose.Types.ObjectId()))).status, 404);
    assert.equal((await OfficeHour.findById(soon._id).lean()).bookedBy, null);
  });

  await t.test('students without an advisor in the advising system cannot book', async () => {
    const unassigned = await makeStudent({ advisorId: null });
    const withRemoved = await makeStudent({ advisorId: removed._id });
    const removedSlot = await slot(removed, 60);
    for (const student of [unassigned, withRemoved]) {
      const { body } = await getMine(student);
      assert.equal(body.advisor, null);
      assert.deepEqual(body.items, []);
    }
    assert.equal((await book(withRemoved, id(removedSlot))).status, 409);
  });

  await t.test('two students booking the same slot at once: only one gets it', async () => {
    const [a, b] = await Promise.all([makeStudent(), makeStudent()]);
    const contested = await slot(rania, 90);
    const results = await Promise.all([book(a, id(contested)), book(b, id(contested))]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
    assert.match(results.find(({ status }) => status === 409).body.message, /just booked by someone else/);
    await OfficeHour.deleteOne({ _id: contested._id });
  });

  await t.test('one student booking two slots at once never holds two', async () => {
    const student = await makeStudent();
    const slots = await Promise.all([slot(rania, 100), slot(rania, 101), slot(rania, 102)]);
    const results = await Promise.all(slots.map((s) => book(student, id(s))));
    assert.ok(results.filter(({ status }) => status === 200).length <= 1);
    assert.ok(await OfficeHour.countDocuments({ bookedBy: student._id }) <= 1);
    await OfficeHour.deleteMany({ _id: { $in: slots.map((s) => s._id) } });
  });

  await t.test('a student cancels their own booking up to 12 hours before, and the advisor is told', async () => {
    const student = await makeStudent();
    const stranger = await makeStudent();
    const later = await slot(rania, 120);
    assert.equal((await book(student, id(later))).status, 200);
    assert.equal((await cancel(stranger, id(later))).status, 409);
    const cancelled = await cancel(student, id(later));
    assert.equal(cancelled.status, 200);
    assert.equal((await OfficeHour.findById(later._id).lean()).bookedBy, null);
    const notice = await Notification.findOne({ userId: rania._id }).sort({ createdAt: -1 }).lean();
    assert.match(notice.message, /cancelled their booking for .*\. The slot is free again\.$/);
    assert.equal((await cancel(student, id(later))).status, 409);
    // The slot can be booked again
    assert.equal((await book(stranger, id(later))).status, 200);

    const soon = await slot(rania, 5, { bookedBy: student._id, bookedAt: new Date() });
    assert.equal((await getMine(student)).body.booking.canCancel, false);
    const tooLate = await cancel(student, id(soon));
    assert.equal(tooLate.status, 409);
    assert.match(tooLate.body.message, /at least 12 hours before/);
    assert.equal(String((await OfficeHour.findById(soon._id).lean()).bookedBy), id(student));
  });

  await t.test('an advisor deletes only their own free slots', async () => {
    const student = await makeStudent();
    const free = await slot(rania, 130);
    const taken = await slot(rania, 140, { bookedBy: student._id, bookedAt: new Date() });
    const sherifs = await slot(sherif, 150);
    assert.equal((await call('DELETE', `/api/office-hours/${id(sherifs)}`, rania)).status, 404);
    const refused = await call('DELETE', `/api/office-hours/${id(taken)}`, rania);
    assert.equal(refused.status, 409);
    assert.match(refused.body.message, /booked office hour cannot be deleted/);
    const deleted = await call('DELETE', `/api/office-hours/${id(free)}`, rania);
    assert.equal(deleted.status, 200);
    assert.equal(deleted.body.officeHour.id, id(free));
    assert.equal(await OfficeHour.exists({ _id: free._id }), null);
  });

  await t.test('the advisor lists upcoming slots soonest first and past slots latest first', async () => {
    const upcoming = await call('GET', '/api/office-hours', rania);
    assert.equal(upcoming.status, 200);
    assert.equal(upcoming.body.pageSize, 25);
    const starts = upcoming.body.items.map((item) => new Date(item.startsAt).getTime());
    assert.deepEqual(starts, [...starts].sort((a, b) => a - b));
    assert.ok(upcoming.body.items.every((item) => item.status !== 'Ended'));
    await slot(rania, -30);
    const past = await call('GET', '/api/office-hours?when=past', rania);
    assert.ok(past.body.items.length >= 2 && past.body.items.every((item) => item.status === 'Ended'));
    const pastStarts = past.body.items.map((item) => new Date(item.startsAt).getTime());
    assert.deepEqual(pastStarts, [...pastStarts].sort((a, b) => b - a));
    assert.equal((await call('GET', '/api/office-hours?when=soon', rania)).status, 400);
  });
});
