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
import GraduationPlan from '../models/graduation-plan.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';

// Reqs 11-15: add/remove advisors, emails, assign/reassign with history, my-advisor
test('advisor membership and assignment API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  delete process.env.SMTP_HOST;
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('advisor_api_test'));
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
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  };
  const emails = [];
  t.mock.method(console, 'log', (text) => emails.push(text));

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Tarek Hosny', email: 'tarek.hosny@guc.edu.eg', passwordHash });
  const rania = await Advisor.create({
    fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', passwordHash, inAdvisingSystem: false,
  });
  const dina = await Advisor.create({
    fullName: 'Dina Mansour', email: 'dina.mansour@guc.edu.eg', passwordHash, inAdvisingSystem: true,
  });
  const inactive = await Advisor.create({
    fullName: 'Inactive Advisor', email: 'inactive.advisor@guc.edu.eg', passwordHash,
    inAdvisingSystem: false, isActive: false,
  });
  const advising = await Student.create({
    fullName: 'Nour Adel', email: 'nour.adel@student.guc.edu.eg', passwordHash,
    studentId: '64-11872', studentType: 'Advising', major: 'DMET', currentSemester: 5, gpa: 2.4,
    advisorId: dina._id,
    assignedBy: coordinator._id,
    advisorHistory: [{ advisorId: dina._id, assignedBy: coordinator._id, assignedAt: new Date('2026-09-01') }],
  });
  const unassigned = await Student.create({
    fullName: 'Ahmed Samir', email: 'ahmed.samir@student.guc.edu.eg', passwordHash,
    studentId: '64-16702', studentType: 'Advising', major: 'DMET', currentSemester: 6, gpa: 3.2,
    advisorId: null, advisorRemovedAt: new Date('2026-10-01'),
  });
  const normal = await Student.create({
    fullName: 'Ali Mahmoud', email: 'ali.mahmoud@student.guc.edu.eg', passwordHash,
    studentId: '67-10112', studentType: 'Normal', major: 'CS', currentSemester: 3, gpa: 1.7,
  });

  const day = 86400000;
  const term = await AcademicTerm.create({
    season: 'Winter', academicYear: '2026/2027',
    termStart: new Date(Date.now() - day), termEnd: new Date(Date.now() + 100 * day),
    teachingStart: new Date(Date.now() - day), teachingEnd: new Date(Date.now() + 90 * day),
    advisingDeadline: new Date(Date.now() + 10 * day), swapDeadline: new Date(Date.now() + 20 * day),
    createdBy: admin._id,
  });
  const schedule = await StudentSchedule.create({
    studentId: advising._id, termId: term._id, status: 'Draft', courseIds: [], slotIds: [],
  });
  const plan = await GraduationPlan.create({
    studentId: advising._id, createdBy: dina._id, status: 'Draft', entries: [],
  });

  await t.test('only a Coordinator manages advisors and assignments', async () => {
    assert.equal((await call('GET', '/api/advisors')).status, 401);
    assert.equal((await call('GET', '/api/advisors', admin)).status, 403);
    assert.equal((await call('GET', '/api/advisors', dina)).status, 403);
    assert.equal((await call('GET', '/api/advisors/assignments', advising)).status, 403);
    assert.equal((await call('POST', '/api/advisors', rania, { email: rania.email })).status, 403);
  });

  await t.test('lookup shows the advisor full name before adding (req 11)', async () => {
    const found = await call('GET', `/api/advisors/lookup?email=${encodeURIComponent(rania.email)}`, coordinator);
    assert.equal(found.status, 200);
    assert.equal(found.body.advisor.fullName, 'Rania Fouad');
    assert.equal(found.body.advisor.inAdvisingSystem, false);
    assert.equal((await call('GET', '/api/advisors/lookup?email=nobody@guc.edu.eg', coordinator)).status, 404);
    assert.equal((await call('GET', '/api/advisors/lookup?email=bad@student.guc.edu.eg', coordinator)).status, 400);
  });

  await t.test('adding an advisor emails them and lists them (reqs 11, 13)', async () => {
    emails.length = 0;
    const added = await call('POST', '/api/advisors', coordinator, { email: `  ${rania.email.toUpperCase()}  ` });
    assert.equal(added.status, 200);
    assert.equal(added.body.advisor.inAdvisingSystem, true);
    assert.equal(added.body.emailSent, true);
    assert.ok(emails.some((text) => text.includes('To: rania.fouad@guc.edu.eg') && /added to the Diwan advising system/.test(text)));
    assert.equal((await call('GET', '/api/advisors', coordinator)).body.advisors.map(({ email }) => email).sort().join(),
      'dina.mansour@guc.edu.eg,rania.fouad@guc.edu.eg');
    assert.match((await call('POST', '/api/advisors', coordinator, { email: rania.email })).body.message, /already/);
    assert.match((await call('POST', '/api/advisors', coordinator, { email: inactive.email })).body.message, /deactivated/);
  });

  await t.test('assigning and reassigning preserves schedule and plans and records history (req 14)', async () => {
    const assigned = await call('PUT', `/api/advisors/assignments/${advising.studentId}`, coordinator, {
      advisorEmail: rania.email,
    });
    assert.equal(assigned.status, 200);
    assert.equal(assigned.body.student.advisor.email, rania.email);
    assert.equal(assigned.body.previousAdvisor.email, dina.email);

    const stored = await Student.findById(advising._id).lean();
    assert.equal(String(stored.advisorId), String(rania._id));
    assert.equal(stored.advisorRemovedAt, null);
    assert.equal(stored.advisorHistory.length, 2);
    assert.equal(stored.advisorHistory[0].endReason, 'reassigned');
    assert.ok(stored.advisorHistory[0].endedAt);
    assert.equal(String(stored.advisorHistory[1].advisorId), String(rania._id));

    assert.equal(String((await StudentSchedule.findById(schedule._id)).studentId), String(advising._id));
    assert.equal((await StudentSchedule.findById(schedule._id)).status, 'Draft');
    assert.equal(String((await GraduationPlan.findById(plan._id)).studentId), String(advising._id));
    assert.equal((await GraduationPlan.findById(plan._id)).status, 'Draft');

    const history = await call('GET', `/api/advisors/assignments/${advising.studentId}/history`, coordinator);
    assert.equal(history.status, 200);
    assert.equal(history.body.history[0].advisor.email, rania.email);
    assert.equal(history.body.history[0].endReason, null);
    assert.equal(history.body.history[1].endReason, 'reassigned');

    assert.match((await call('PUT', `/api/advisors/assignments/${advising.studentId}`, coordinator, {
      advisorEmail: rania.email,
    })).body.message, /already/);
    assert.equal((await call('PUT', `/api/advisors/assignments/${normal.studentId}`, coordinator, {
      advisorEmail: rania.email,
    })).status, 404);
  });

  await t.test('two reassignments at once: only one succeeds', async () => {
    const results = await Promise.all([
      call('PUT', `/api/advisors/assignments/${advising.studentId}`, coordinator, { advisorEmail: dina.email }),
      call('PUT', `/api/advisors/assignments/${advising.studentId}`, coordinator, { advisorEmail: dina.email }),
    ]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
  });

  await t.test('removing an advisor flags students, keeps past actions and emails them (reqs 12, 13)', async () => {
    emails.length = 0;
    // dina currently has advising after the race above
    const removed = await call('DELETE', `/api/advisors/${encodeURIComponent(dina.email)}`, coordinator);
    assert.equal(removed.status, 200);
    assert.equal(removed.body.advisor.inAdvisingSystem, false);
    assert.equal(removed.body.flaggedStudentCount, 1);
    assert.equal(removed.body.emailSent, true);
    assert.ok(emails.some((text) => text.includes('To: dina.mansour@guc.edu.eg') && /removed from the Diwan advising system/.test(text)));

    const flagged = await Student.findById(advising._id).lean();
    assert.equal(flagged.advisorId, null);
    assert.ok(flagged.advisorRemovedAt);
    assert.equal(flagged.advisorHistory.at(-1).endReason, 'advisorRemoved');

    // Past schedule and plan stay
    assert.ok(await StudentSchedule.exists({ _id: schedule._id }));
    assert.ok(await GraduationPlan.exists({ _id: plan._id }));

    // Removed advisor can still log in to protected routes that do not need membership
    assert.equal((await call('GET', '/api/auth/me', dina)).status, 200);
    assert.match((await call('DELETE', `/api/advisors/${encodeURIComponent(dina.email)}`, coordinator)).body.message, /not in the advising system/);
  });

  await t.test('assignment list filters assigned, unassigned and flagged students', async () => {
    const flagged = await call('GET', '/api/advisors/assignments?status=flagged', coordinator);
    assert.equal(flagged.status, 200);
    assert.ok(flagged.body.students.every(({ needsReassignment }) => needsReassignment));
    assert.ok(flagged.body.students.some(({ studentId }) => studentId === advising.studentId));
    assert.ok(flagged.body.students.some(({ studentId }) => studentId === unassigned.studentId));

    const unassignedList = await call('GET', '/api/advisors/assignments?status=unassigned', coordinator);
    assert.ok(unassignedList.body.students.every(({ advisor }) => advisor == null));
    assert.equal((await call('GET', '/api/advisors/assignments?search=64-16702', coordinator)).body.students.length, 1);
  });

  await t.test('an advising student sees their own advisor name and email (req 15)', async () => {
    await call('PUT', `/api/advisors/assignments/${advising.studentId}`, coordinator, { advisorEmail: rania.email });
    const mine = await call('GET', '/api/advisors/my-advisor', advising);
    assert.equal(mine.status, 200);
    assert.equal(mine.body.advisor.fullName, 'Rania Fouad');
    assert.equal(mine.body.advisor.email, 'rania.fouad@guc.edu.eg');
    assert.equal(mine.body.advisorRemoved, false);

    const flagged = await call('GET', '/api/advisors/my-advisor', unassigned);
    assert.equal(flagged.status, 200);
    assert.equal(flagged.body.advisor, null);
    assert.equal(flagged.body.advisorRemoved, true);

    assert.equal((await call('GET', '/api/advisors/my-advisor', normal)).status, 403);
    assert.equal((await call('GET', '/api/advisors/my-advisor', coordinator)).status, 403);
  });
});
