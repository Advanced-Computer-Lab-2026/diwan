import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Admin from '../models/admin.js';
import Coordinator from '../models/coordinator.js';
import Student from '../models/student.js';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import Slot from '../models/slot.js';
import StudentSchedule from '../models/student-schedule.js';
import { GOOGLE_CALENDAR_SCOPE } from '../services/google-calendar.js';

// Req 116: a student syncs their own processed schedule to Google Calendar through OAuth
test('calendar sync API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
  process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
  process.env.GOOGLE_REDIRECT_URI = 'http://127.0.0.1:5173/api/calendar/google/callback';

  // A fake Google: calls to https:// are answered here, calls to our test server pass through
  const realFetch = globalThis.fetch;
  const google = { scope: GOOGLE_CALENDAR_SCOPE, tokenOk: true, events: new Map(), calls: [] };
  globalThis.fetch = async (url, options = {}) => {
    const address = String(url);
    if (!address.startsWith('https://')) return realFetch(url, options);
    const method = options.method ?? 'GET';
    google.calls.push({ method, address });
    if (address.startsWith('https://oauth2.googleapis.com/token')) {
      return google.tokenOk
        ? Response.json({ access_token: 'fake-access-token', scope: google.scope })
        : Response.json({ error: 'invalid_grant' }, { status: 400 });
    }
    const id = new URL(address).pathname.split('/events/')[1];
    const body = options.body ? JSON.parse(options.body) : null;
    if (method === 'PUT') {
      if (!google.events.has(id)) return Response.json({}, { status: 404 });
      google.events.set(id, body);
      return Response.json(body);
    }
    if (method === 'POST') {
      google.events.set(body.id, body);
      return Response.json(body);
    }
    if (method === 'DELETE') {
      google.events.delete(id);
      return new Response(null, { status: 204 });
    }
    return Response.json({ items: [...google.events.values()].map((event) => ({ id: event.id })) });
  };
  t.after(() => { globalThis.fetch = realFetch; });

  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('calendar_sync_test'));
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${server.address().port}`;
  const loginCookie = (actor) => `token=${jwt.sign({ id: actor._id }, process.env.JWT_SECRET)}`;

  // Step 1: the page asks for Google's link; returns the link and the state cookie
  const connect = async (actor) => {
    const response = await realFetch(`${base}/api/calendar/google/connect`, {
      method: 'POST',
      headers: actor ? { Cookie: loginCookie(actor) } : {},
    });
    const body = await response.json();
    const stateCookie = response.headers.getSetCookie().find((cookie) => cookie.startsWith('calendarOauthState='));
    return { status: response.status, body, stateCookie: stateCookie?.split(';')[0] };
  };
  // Step 2: Google sends the browser back; returns where the server redirects it
  const callback = async (actor, query, stateCookie) => {
    const cookies = [actor && loginCookie(actor), stateCookie].filter(Boolean).join('; ');
    const response = await realFetch(`${base}/api/calendar/google/callback?${new URLSearchParams(query)}`, {
      headers: cookies ? { Cookie: cookies } : {},
      redirect: 'manual',
    });
    return { status: response.status, location: response.headers.get('location') };
  };
  const fullSync = async (actor) => {
    const started = await connect(actor);
    const state = new URL(started.body.authUrl).searchParams.get('state');
    return callback(actor, { code: 'one-time-code', state }, started.stateCookie);
  };

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const makeStudent = (n) => ({
    fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`, passwordHash,
    studentId: `64-${10000 + n}`, studentType: 'Advising', major: 'CS', currentSemester: 5,
  });
  const [student, reviewing, other] = await Student.create([makeStudent(1), makeStudent(2), makeStudent(3)]);

  const day = 86400000;
  const term = await AcademicTerm.create({
    season: 'Winter', academicYear: '2026/2027', termStart: new Date(Date.now() - day), termEnd: new Date(Date.now() + 120 * day),
    teachingStart: new Date(Date.now() - day), teachingEnd: new Date(Date.now() + 100 * day),
    advisingDeadline: new Date(Date.now() + 10 * day), swapDeadline: new Date(Date.now() + 20 * day), createdBy: admin._id,
  });
  const instructor = await Instructor.create({ fullName: 'Dr. Sara Ali', email: 'sara.ali@guc.edu.eg' });
  const course = await Course.create({
    code: 'CSEN 501', name: 'Databases', creditHours: 4, type: 'core',
    studyPlan: [{ major: 'CS', semester: 5 }], offeringSeasons: ['Winter'], createdBy: admin._id,
  });
  const offering = await CourseOffering.create({
    courseId: course._id, termId: term._id, instructorIds: [instructor._id],
    eligibleGroups: [{ major: 'CS', semester: 5 }], isPublished: true, createdBy: admin._id,
  });
  const lecture = await Slot.create({
    offeringId: offering._id, type: 'Lecture', groupNumber: 1,
    sessions: [{ day: 'Sunday', startTime: '08:15', endTime: '09:45', room: 'H13' }], maxCapacity: 30,
  });
  const tutorial = await Slot.create({
    offeringId: offering._id, type: 'Tutorial', groupNumber: 2, lectureGroup: 1,
    sessions: [{ day: 'Tuesday', startTime: '10:00', endTime: '11:30', room: 'C7.203' }], maxCapacity: 30,
  });
  const schedule = await StudentSchedule.create({
    studentId: student._id, termId: term._id, slotIds: [lecture._id, tutorial._id], status: 'Processed',
  });
  await StudentSchedule.create({
    studentId: reviewing._id, termId: term._id, slotIds: [lecture._id], status: 'Ready for Student Review',
  });

  await t.test('only logged-in students can start a sync', async () => {
    assert.equal((await connect(null)).status, 401);
    assert.equal((await connect(coordinator)).status, 403);
    assert.equal((await connect(admin)).status, 403);
  });

  await t.test('a logged-out return from Google goes to the login page', async () => {
    const { status, location } = await callback(null, { code: 'x', state: 'y' });
    assert.equal(status, 302);
    assert.equal(location, '/login');
  });

  await t.test('only a processed schedule can be synced', async () => {
    const notProcessed = await connect(reviewing);
    assert.equal(notProcessed.status, 409);
    assert.match(notProcessed.body.message, /once it is processed/);
    const none = await connect(other);
    assert.equal(none.status, 404);
  });

  await t.test('the Google link asks only for calendar events and carries the state', async () => {
    const { status, body, stateCookie } = await connect(student);
    assert.equal(status, 200);
    const link = new URL(body.authUrl);
    assert.equal(link.origin, 'https://accounts.google.com');
    assert.equal(link.searchParams.get('scope'), GOOGLE_CALENDAR_SCOPE);
    assert.equal(link.searchParams.get('client_id'), process.env.GOOGLE_CLIENT_ID);
    assert.ok(stateCookie.includes(link.searchParams.get('state')));
    assert.equal(google.calls.length, 0, 'nothing is sent to Google before the student allows access');
  });

  await t.test('a return without the matching state is refused', async () => {
    const started = await connect(student);
    const forged = await callback(student, { code: 'stolen-code', state: 'a'.repeat(64) }, started.stateCookie);
    assert.equal(forged.location, '/schedule?calendarSync=error&reason=CONNECTION_EXPIRED');
    const noCookie = await callback(student, { code: 'stolen-code', state: 'a'.repeat(64) });
    assert.equal(noCookie.location, '/schedule?calendarSync=error&reason=CONNECTION_EXPIRED');
    // Another student cannot finish a connection this student started
    const state = new URL(started.body.authUrl).searchParams.get('state');
    const otherUser = await callback(reviewing, { code: 'x', state }, started.stateCookie);
    assert.equal(otherUser.location, '/schedule?calendarSync=error&reason=CONNECTION_EXPIRED');
    assert.equal(google.calls.length, 0);
  });

  await t.test('cancelling on Google adds nothing', async () => {
    const started = await connect(student);
    const state = new URL(started.body.authUrl).searchParams.get('state');
    const { location } = await callback(student, { error: 'access_denied', state }, started.stateCookie);
    assert.equal(location, '/schedule?calendarSync=error&reason=CONNECTION_CANCELLED');
    assert.equal(google.calls.length, 0);
  });

  await t.test('unticking the calendar permission is reported', async () => {
    google.scope = 'openid';
    try {
      const { location } = await fullSync(student);
      assert.equal(location, '/schedule?calendarSync=error&reason=CALENDAR_PERMISSION_DENIED');
      assert.equal(google.events.size, 0);
    } finally {
      google.scope = GOOGLE_CALENDAR_SCOPE;
    }
  });

  await t.test('a processed schedule becomes weekly events in Cairo time', async () => {
    const { status, location } = await fullSync(student);
    assert.equal(status, 302);
    assert.equal(location, '/schedule?calendarSync=success&events=2');

    const events = [...google.events.values()];
    const lectureEvent = events.find((event) => event.summary === 'CSEN 501 Databases (Lecture)');
    assert.equal(lectureEvent.location, 'H13');
    assert.equal(lectureEvent.description, 'Lecture group 1\nInstructor: Dr. Sara Ali');
    assert.equal(lectureEvent.start.timeZone, 'Africa/Cairo');
    assert.match(lectureEvent.start.dateTime, /T08:15:00$/);
    assert.match(lectureEvent.recurrence[0], /^RRULE:FREQ=WEEKLY;UNTIL=\d{8}T235959Z$/);
    assert.deepEqual(lectureEvent.extendedProperties, { private: { diwanScheduleId: String(schedule._id) } });
    assert.ok(events.some((event) => event.summary === 'CSEN 501 Databases (Tutorial)'));
  });

  await t.test('syncing again updates the same events instead of duplicating them', async () => {
    google.calls.length = 0;
    const { location } = await fullSync(student);
    assert.equal(location, '/schedule?calendarSync=success&events=2');
    assert.equal(google.events.size, 2);
    const created = google.calls.filter((call) => call.method === 'POST' && call.address.includes('/calendar/v3/'));
    assert.equal(created.length, 0);
  });

  await t.test('a course group removed from the schedule is removed from the calendar', async () => {
    await StudentSchedule.updateOne({ _id: schedule._id }, { $set: { slotIds: [lecture._id] } });
    const { location } = await fullSync(student);
    assert.equal(location, '/schedule?calendarSync=success&events=1');
    assert.deepEqual([...google.events.values()].map((event) => event.summary), ['CSEN 501 Databases (Lecture)']);
  });

  await t.test('Google refusing the code is reported without changing the calendar', async () => {
    google.tokenOk = false;
    try {
      const { location } = await fullSync(student);
      assert.equal(location, '/schedule?calendarSync=error&reason=GOOGLE_SIGN_IN_FAILED');
      assert.equal(google.events.size, 1);
    } finally {
      google.tokenOk = true;
    }
  });

  await t.test('without Google settings the server says sync is not set up', async () => {
    const saved = process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_CLIENT_SECRET;
    try {
      const { status, body } = await connect(student);
      assert.equal(status, 503);
      assert.match(body.message, /not set up/);
    } finally {
      process.env.GOOGLE_CLIENT_SECRET = saved;
    }
  });
});
