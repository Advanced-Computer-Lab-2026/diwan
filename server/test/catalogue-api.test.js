import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../models/user.js';
import Admin from '../models/admin.js';
import Student from '../models/student.js';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import StudentSchedule from '../models/student-schedule.js';

test('catalogue and term API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('catalogue_test'));
  await Promise.all([User.init(), AcademicTerm.init(), Course.init()]);
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${server.address().port}`;
  const passwordHash = await bcrypt.hash('test-password-only', 4);
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const student = await Student.create({
    fullName: 'Student', email: 'student@student.guc.edu.eg', passwordHash,
    studentId: '64-10001', studentType: 'Normal', major: 'CS', currentSemester: 3, gpa: 2,
  });
  const token = (actor) => jwt.sign({ id: actor._id }, process.env.JWT_SECRET);
  const request = async (path, actor = admin, options = {}) => {
    const response = await fetch(`${base}${path}`, {
      ...options,
      headers: {
        ...(actor ? { Cookie: `token=${token(actor)}` } : {}),
        ...options.headers,
      },
    });
    const text = await response.text();
    let body;
    try { body = JSON.parse(text); } catch { body = { raw: text }; }
    return { status: response.status, body };
  };
  const send = (method, path, value, actor = admin) => request(path, actor, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value),
  });
  const upload = (csv, query = '') => request(`/api/courses/import${query}`, admin, {
    method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: csv,
  });

  await t.test('access rules', async () => {
    assert.equal((await request('/api/terms', null)).status, 401);
    assert.equal((await request('/api/courses', null)).status, 401);
    assert.equal((await request('/api/terms', student)).status, 200);
    assert.equal((await request('/api/courses', student)).status, 200);
    assert.equal((await send('POST', '/api/terms', {}, student)).status, 403);
    assert.equal((await send('POST', '/api/courses', {}, student)).status, 403);
    const csv = await request('/api/courses/import', student, { method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: 'code' });
    assert.equal(csv.status, 403);
    assert.ok(csv.body.message);
  });

  await t.test('terms use Cairo calendar days and cannot overlap', async () => {
    // Stored at Cairo midnight like the seed: 31 January 2027 in Cairo is still 30 January in UTC.
    const cairoMidnight = (day) => new Date(`${day}T00:00:00+02:00`);
    const winter = await AcademicTerm.create({
      season: 'Winter', academicYear: '2026/2027',
      termStart: cairoMidnight('2026-11-01'), termEnd: cairoMidnight('2027-01-31'),
      teachingStart: cairoMidnight('2026-11-01'), teachingEnd: cairoMidnight('2027-01-31'),
      advisingDeadline: cairoMidnight('2026-11-15'), swapDeadline: cairoMidnight('2026-11-01'),
      createdBy: admin._id,
    });
    const edited = await send('PATCH', `/api/terms/${winter._id}`, { swapDeadline: '2026-11-20' });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));

    const spring = {
      season: 'Spring', academicYear: '2026/2027',
      termStart: '2027-01-31', termEnd: '2027-07-30',
      teachingStart: '2027-02-01', teachingEnd: '2027-07-30',
      advisingDeadline: '2027-02-10', swapDeadline: '2027-02-10',
    };
    const sameDay = await send('POST', '/api/terms', spring);
    assert.equal(sameDay.status, 409);
    assert.equal(sameDay.body.code, 'TERM_OVERLAP');

    const created = await send('POST', '/api/terms', { ...spring, termStart: '2027-02-01' });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.data.name, 'Spring 2026/2027');

    const backwards = await send('POST', '/api/terms', { ...spring, season: 'Summer', termStart: '2027-07-01', termEnd: '2027-03-01' });
    assert.equal(backwards.status, 400, JSON.stringify(backwards.body));
    assert.ok(backwards.body.details.some((detail) => detail.path === 'termEnd'));

    const moved = await send('PATCH', `/api/terms/${created.body.data.id}`, { termStart: '2027-01-15' });
    assert.equal(moved.status, 409);
    assert.equal(moved.body.code, 'TERM_OVERLAP');

    const duplicate = await send('POST', '/api/terms', { ...spring, termStart: '2027-02-01' });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.code, 'TERM_EXISTS');

    const late = await send('PATCH', `/api/terms/${winter._id}`, { advisingDeadline: '2027-02-15' });
    assert.equal(late.status, 400);
    assert.equal(late.body.details[0].path, 'advisingDeadline');

    const list = await request('/api/terms', student);
    assert.equal(list.body.total, 2);
    assert.equal((await request('/api/terms/not-an-id')).status, 400);
  });

  await t.test('course create, update, prerequisites and delete', async () => {
    const base = {
      name: 'Introduction to Computer Science', creditHours: 4, type: 'core',
      studyPlan: [{ major: 'CS', semester: 1 }], offeringSeasons: ['Winter'],
    };
    const intro = await send('POST', '/api/courses', { ...base, code: 'CSEN 102' });
    assert.equal(intro.status, 201, JSON.stringify(intro.body));
    const next = await send('POST', '/api/courses', { ...base, code: 'CSEN 202', name: 'Programming', prerequisites: ['CSEN 102'] });
    assert.equal(next.status, 201, JSON.stringify(next.body));

    const loop = await send('PATCH', `/api/courses/${intro.body.data.id}`, { prerequisites: ['CSEN 202'] });
    assert.equal(loop.status, 400);
    assert.match(loop.body.details[0].message, /loop/);

    const both = await send('POST', '/api/courses', { ...base, code: 'CSEN 103', offeringSeasons: ['Winter', 'Spring'] });
    assert.equal(both.status, 400);

    const detail = await request(`/api/courses/${intro.body.data.id}`, student);
    assert.equal(detail.body.data.requiredBy[0].code, 'CSEN 202');

    assert.equal((await request(`/api/courses/${next.body.data.id}`, admin, { method: 'DELETE' })).status, 200);
  });

  await t.test('CSV import checks every row before writing anything', async () => {
    const header = 'code,name,creditHours,type,studyPlan,offeringSeasons,prerequisites,lectureHours,tutorialHours,labHours';
    const good = [
      header,
      'CSEN 301,Data Structures,6,core,CS:3;DMET:3,Winter,CSEN 102,2,2,2',
      'CSEN 102,Introduction to Computer Science,4,core,CS:1,Winter,,2,2,0',
    ].join('\n');
    const before = await Course.countDocuments();

    const bad = await upload([header, 'CSEN 401,Bad,4,core,CS:4,Winter,CSEN 999,,,', 'CSEN 402,Fine,4,core,CS:4,Spring,,,,'].join('\n'));
    assert.equal(bad.status, 400);
    assert.equal(bad.body.code, 'IMPORT_INVALID');
    assert.equal(bad.body.details[0].line, 2);
    assert.equal(await Course.countDocuments(), before);

    const preview = await upload(good, '?dryRun=true');
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    assert.deepEqual([preview.body.data.created, preview.body.data.updated], [1, 1]);
    assert.equal(await Course.countDocuments(), before);

    const imported = await upload(good);
    assert.equal(imported.status, 200);
    assert.equal(await Course.countDocuments(), before + 1);
    const created = await Course.findOne({ code: 'CSEN 301' }).populate('prerequisites', 'code');
    assert.equal(created.prerequisites[0].code, 'CSEN 102');
    assert.equal(String(created.createdBy), String(admin._id));

    const tooLarge = await upload(`${header}\n${'x'.repeat(1024 * 1024)}`);
    assert.equal(tooLarge.status, 413);
    assert.equal(tooLarge.body.code, 'FILE_TOO_LARGE');
  });

  await t.test('slotless draft selections prevent catalogue deletion', async () => {
    const course = await Course.create({
      code: 'CSEN 901', name: 'Selected draft course', creditHours: 4, type: 'core',
      studyPlan: [{ major: 'CS', semester: 9 }], offeringSeasons: ['Winter'], createdBy: admin._id,
    });
    const term = await AcademicTerm.findOne();
    await StudentSchedule.create({ studentId: student._id, termId: term._id, courseIds: [course._id] });
    const result = await request(`/api/courses/${course._id}`, admin, { method: 'DELETE' });
    assert.equal(result.status, 409);
    assert.ok(result.body.details.some(({ source }) => source === 'student-schedule'));
    assert.ok(await Course.exists({ _id: course._id }));
  });

  // Req 21: an offering that references a course blocks catalogue deletion
  await t.test('an offering blocks course deletion', async () => {
    const course = await Course.create({
      code: 'CSEN 902', name: 'Offered course', creditHours: 4, type: 'core',
      studyPlan: [{ major: 'CS', semester: 9 }], offeringSeasons: ['Winter'], createdBy: admin._id,
    });
    const term = await AcademicTerm.findOne();
    const instructor = await Instructor.create({ fullName: 'Dr. Test', email: 'instructor@guc.edu.eg' });
    await CourseOffering.create({
      courseId: course._id, termId: term._id, instructorIds: [instructor._id],
      eligibleGroups: [{ major: 'CS', semester: 9 }], isPublished: false, createdBy: admin._id,
    });
    const result = await request(`/api/courses/${course._id}`, admin, { method: 'DELETE' });
    assert.equal(result.status, 409);
    assert.equal(result.body.code, 'COURSE_IN_USE');
    assert.ok(result.body.details.some(({ source }) => source === 'offering'));
    assert.ok(await Course.exists({ _id: course._id }));
  });
});
