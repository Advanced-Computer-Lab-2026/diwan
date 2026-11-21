import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Student from '../models/student.js';
import AcademicTerm from '../models/academic-term.js';
import ScheduleActivity from '../models/schedule-activity.js';
import { recordScheduleActivity } from '../utils/schedule-activity.js';

// Req 123-126: schedule activity history
test('schedule activity API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });
  await mongoose.connect(mongo.getUri('schedule_activity_test'));
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, actor, csv = false) => {
    const response = await fetch(`${base}${path}`, {
      headers: actor ? {
        Cookie: `token=${jwt.sign({ id: String(actor._id) }, process.env.JWT_SECRET)}`,
      } : {},
    });
    return {
      status: response.status,
      body: csv ? await response.text() : await response.json(),
      headers: response.headers,
    };
  };

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Mona Admin', email: 'mona.admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Tarek Coordinator', email: 'tarek.coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({
    fullName: 'Rania Advisor',
    email: 'rania.advisor@guc.edu.eg',
    passwordHash,
    inAdvisingSystem: true,
  });
  const [advising, secondAdvising, normal] = await Student.create([
    {
      fullName: 'Sara Advising', email: 'sara.advising@student.guc.edu.eg', passwordHash,
      studentId: '64-12345', studentType: 'Advising', major: 'CS', currentSemester: 5,
      gpa: 2.1, advisorId: advisor._id,
    },
    {
      fullName: 'Omar Advising', email: 'omar.advising@student.guc.edu.eg', passwordHash,
      studentId: '64-54321', studentType: 'Advising', major: 'DMET', currentSemester: 5,
      gpa: 3.8, advisorId: advisor._id,
    },
    {
      fullName: 'Ali Normal', email: 'ali.normal@student.guc.edu.eg', passwordHash,
      studentId: '67-11111', studentType: 'Normal', major: 'CS', currentSemester: 5,
    },
  ]);
  const term = await AcademicTerm.create({
    season: 'Winter',
    academicYear: '2026/2027',
    termStart: new Date('2026-11-01T22:00:00.000Z'),
    termEnd: new Date('2027-01-31T22:00:00.000Z'),
    teachingStart: new Date('2026-11-01T22:00:00.000Z'),
    teachingEnd: new Date('2027-01-30T22:00:00.000Z'),
    advisingDeadline: new Date('2026-11-05T21:00:00.000Z'),
    swapDeadline: new Date('2026-11-10T21:00:00.000Z'),
    createdBy: admin._id,
  });

  await recordScheduleActivity({
    studentId: advising._id,
    termId: term._id,
    action: 'Processed',
    staffId: advisor._id,
  });
  await recordScheduleActivity({
    studentId: advising._id,
    termId: term._id,
    action: 'Reopened',
    staffId: coordinator._id,
    reason: '=HYPERLINK("bad")',
  });
  await recordScheduleActivity({
    studentId: secondAdvising._id,
    termId: term._id,
    action: 'Processed',
    staffId: coordinator._id,
  });
  await ScheduleActivity.updateMany({}, {
    $set: {
      createdAt: new Date('2026-11-03T10:00:00.000Z'),
      updatedAt: new Date('2026-11-03T10:00:00.000Z'),
    },
  });
  await ScheduleActivity.findOneAndUpdate(
    { studentId: secondAdvising._id },
    { $set: { createdAt: new Date('2026-11-02T10:00:00.000Z'), updatedAt: new Date('2026-11-02T10:00:00.000Z') } },
  );
  await ScheduleActivity.create({
    studentId: advising._id,
    termId: term._id,
    action: 'Processed',
    scheduleVersion: 2,
    performedBy: advisor._id,
    createdAt: new Date('2026-11-06T10:00:00.000Z'),
    updatedAt: new Date('2026-11-06T10:00:00.000Z'),
  });

  await t.test('coordinator and admin can list history', async () => {
    const coordinatorResult = await call('/api/schedule-activity', coordinator);
    const adminResult = await call('/api/schedule-activity', admin);
    assert.equal(coordinatorResult.status, 200);
    assert.equal(adminResult.status, 200);
    assert.equal(coordinatorResult.body.pageSize, 25);
    assert.deepEqual(coordinatorResult.body.filterOptions.actions, ['Processed', 'Reopened']);
  });

  await t.test('advisor, student and anonymous actors are refused', async () => {
    assert.equal((await call('/api/schedule-activity', advisor)).status, 403);
    assert.equal((await call('/api/schedule-activity', advising)).status, 403);
    assert.equal((await call('/api/schedule-activity', null)).status, 401);
  });

  await t.test('filters by action and inclusive Cairo date range', async () => {
    const processed = await call('/api/schedule-activity?action=Processed&from=2026-11-03&to=2026-11-06', coordinator);
    assert.equal(processed.status, 200);
    assert.ok(processed.body.items.every((entry) => entry.action === 'Processed'));
    assert.ok(processed.body.items.length >= 1);
    assert.equal((await call('/api/schedule-activity?from=2026-11-06&to=2026-11-03', coordinator)).status, 400);
    assert.equal((await call('/api/schedule-activity?action=Other', coordinator)).status, 400);
  });

  await t.test('searches literally by student ID, staff name and staff GUC email', async () => {
    const studentSearch = await call('/api/schedule-activity?q=64-123', coordinator);
    assert.equal(studentSearch.status, 200);
    assert.ok(studentSearch.body.items.every((entry) => entry.student.studentId.includes('64-123')));

    const nameSearch = await call('/api/schedule-activity?q=Rania%20Advisor', coordinator);
    assert.equal(nameSearch.status, 200);
    assert.ok(nameSearch.body.items.every((entry) => entry.staff.fullName === 'Rania Advisor'));

    const emailSearch = await call('/api/schedule-activity?q=tarek.coordinator@guc.edu.eg', coordinator);
    assert.equal(emailSearch.status, 200);
    assert.ok(emailSearch.body.items.every((entry) => entry.staff.email === 'tarek.coordinator@guc.edu.eg'));
  });

  await t.test('CSV exports filtered history with headers and formula neutralization', async () => {
    const csv = await call('/api/schedule-activity/export?action=Reopened', coordinator, true);
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-disposition'), /diwan-schedule-activity-.*\.csv/);
    assert.match(csv.body, /^Student ID,Student name,Action,Schedule version,Staff name,Staff email,Staff role,Date and time \(Cairo\),Reopening reason/);
    assert.match(csv.body, /"'=HYPERLINK\(""bad""\)"/);
  });

  await t.test('per-student history allows only advising students and returns 404 otherwise', async () => {
    const mine = await call('/api/schedule-activity/students/64-12345', coordinator);
    assert.equal(mine.status, 200);
    assert.ok(mine.body.items.every((entry) => entry.student.studentId === '64-12345'));
    assert.equal((await call('/api/schedule-activity/students/67-11111', coordinator)).status, 404);
    assert.equal((await call('/api/schedule-activity/students/64-99999', coordinator)).status, 404);
  });

  await t.test('processed and reopened versions use the processed count', async () => {
    const versionStudent = await Student.create({
      fullName: 'Version Student', email: 'version.student@student.guc.edu.eg', passwordHash,
      studentId: '64-77777', studentType: 'Advising', major: 'CS', currentSemester: 5,
    });
    const first = await recordScheduleActivity({
      studentId: versionStudent._id, termId: term._id, action: 'Processed', staffId: coordinator._id,
    });
    const reopened = await recordScheduleActivity({
      studentId: versionStudent._id, termId: term._id, action: 'Reopened',
      staffId: advisor._id, reason: 'Corrections',
    });
    const second = await recordScheduleActivity({
      studentId: versionStudent._id, termId: term._id, action: 'Processed', staffId: coordinator._id,
    });
    assert.equal(first.scheduleVersion, 1);
    assert.equal(reopened.scheduleVersion, 1);
    assert.equal(second.scheduleVersion, 2);
  });

  await t.test('pagination uses 25 items per page', async () => {
    const many = [];
    for (let index = 0; index < 26; index += 1) {
      many.push({
        studentId: advising._id,
        termId: term._id,
        action: 'Processed',
        scheduleVersion: 20 + index,
        performedBy: coordinator._id,
      });
    }
    await ScheduleActivity.insertMany(many);
    const first = await call('/api/schedule-activity?q=64-12345&page=1', coordinator);
    const second = await call('/api/schedule-activity?q=64-12345&page=2', coordinator);
    assert.equal(first.status, 200);
    assert.equal(first.body.items.length, 25);
    assert.equal(first.body.pageSize, 25);
    assert.equal(second.body.items.length, second.body.total - 25);
  });
});
