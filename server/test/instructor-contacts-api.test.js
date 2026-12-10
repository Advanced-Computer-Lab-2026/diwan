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
import Instructor from '../models/instructor.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';

const DAY = 86400000;

// Sprint 3: lecturers' and TAs' email and office, per lecture, tutorial and lab group
test('instructor contacts API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('instructor_contacts_test'));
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

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({ fullName: 'Rania Fouad', email: 'rania@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const student = await Student.create({
    fullName: 'Ziad Hesham', email: 'ziad@student.guc.edu.eg', passwordHash, studentId: '64-10458',
    studentType: 'Normal', major: 'CS', currentSemester: 5,
  });
  const amr = await Instructor.create({ fullName: 'Amr Fathy', email: 'amr.fathy@guc.edu.eg', office: 'C7.214' });
  const mona = await Instructor.create({ fullName: 'Mona Adel', email: 'mona.adel@guc.edu.eg', office: 'C7.110' });

  const term = await AcademicTerm.create({
    season: 'Winter', academicYear: '2026/2027', termStart: new Date(Date.now() - DAY), termEnd: new Date(Date.now() + 120 * DAY),
    teachingStart: new Date(Date.now() - DAY), teachingEnd: new Date(Date.now() + 100 * DAY),
    advisingDeadline: new Date(Date.now() + 10 * DAY), swapDeadline: new Date(Date.now() + 20 * DAY), createdBy: admin._id,
  });
  const course = await Course.create({
    code: 'CSEN 501', name: 'Databases', creditHours: 4, type: 'core',
    studyPlan: [{ major: 'CS', semester: 5 }], offeringSeasons: ['Winter'], createdBy: admin._id,
  });
  const offering = await CourseOffering.create({
    courseId: course._id, termId: term._id, instructorIds: [amr._id],
    eligibleGroups: [{ major: 'CS', semester: 5 }], isPublished: true, createdBy: admin._id,
  });
  const lecture = await Slot.create({
    offeringId: offering._id, type: 'Lecture', groupNumber: 1, instructorIds: [amr._id],
    sessions: [{ day: 'Sunday', startTime: '08:15', endTime: '09:45', room: 'H13' }], maxCapacity: 30,
  });
  const tutorial = await Slot.create({
    offeringId: offering._id, type: 'Tutorial', groupNumber: 1, lectureGroup: 1, instructorIds: [mona._id],
    sessions: [{ day: 'Tuesday', startTime: '10:00', endTime: '11:30', room: 'C7.203' }], maxCapacity: 30,
  });
  const lab = await Slot.create({
    offeringId: offering._id, type: 'Lab', groupNumber: 1, lectureGroup: 1,
    sessions: [{ day: 'Wednesday', startTime: '10:00', endTime: '11:30', room: 'C7.301' }], maxCapacity: 20,
  });
  await StudentSchedule.create({ studentId: student._id, termId: term._id, slotIds: [lecture._id, tutorial._id, lab._id], status: 'Processed' });

  await t.test('only the Administrator manages instructors', async () => {
    assert.equal((await call('GET', '/api/instructors', null)).status, 401);
    for (const actor of [coordinator, advisor, student]) {
      assert.equal((await call('GET', '/api/instructors', actor)).status, 403);
      assert.equal((await call('POST', '/api/instructors', actor, { fullName: 'New TA', email: 'new.ta@guc.edu.eg' })).status, 403);
      assert.equal((await call('PATCH', `/api/instructors/${amr._id}`, actor, { office: 'X' })).status, 403);
    }
  });

  await t.test('the Administrator lists and searches instructors with their offices', async () => {
    const all = await call('GET', '/api/instructors', admin);
    assert.equal(all.status, 200);
    assert.deepEqual(all.body.items.map((item) => item.fullName), ['Amr Fathy', 'Mona Adel']);
    assert.equal(all.body.total, 2);
    assert.equal(all.body.pageSize, 25);
    assert.deepEqual(Object.keys(all.body.items[0]).sort(), ['createdAt', 'email', 'fullName', 'id', 'office', 'updatedAt']);
    const byOffice = await call('GET', '/api/instructors?q=c7.110', admin);
    assert.deepEqual(byOffice.body.items.map((item) => item.fullName), ['Mona Adel']);
    assert.equal((await call('GET', '/api/instructors?q=(', admin)).status, 200);
  });

  await t.test('the Administrator adds an instructor, and the office is optional', async () => {
    const created = await call('POST', '/api/instructors', admin, { fullName: '  Hana Mostafa ', email: 'Hana.Mostafa@guc.edu.eg' });
    assert.equal(created.status, 201);
    assert.equal(created.body.instructor.fullName, 'Hana Mostafa');
    assert.equal(created.body.instructor.email, 'hana.mostafa@guc.edu.eg');
    assert.equal(created.body.instructor.office, '');
    const opened = await call('GET', `/api/instructors/${created.body.instructor.id}`, admin);
    assert.equal(opened.body.instructor.email, 'hana.mostafa@guc.edu.eg');
  });

  await t.test('emails must be GUC staff emails and unique, and names are required', async () => {
    assert.equal((await call('POST', '/api/instructors', admin, { fullName: 'Someone', email: 'someone@gmail.com' })).status, 400);
    assert.equal((await call('POST', '/api/instructors', admin, { fullName: '', email: 'someone@guc.edu.eg' })).status, 400);
    const duplicate = await call('POST', '/api/instructors', admin, { fullName: 'Amr Again', email: 'AMR.FATHY@guc.edu.eg' });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.message, 'Another instructor already uses this email.');
    const taken = await call('PATCH', `/api/instructors/${mona._id}`, admin, { email: 'amr.fathy@guc.edu.eg' });
    assert.equal(taken.status, 409);
    // Keeping one's own email is not a clash
    assert.equal((await call('PATCH', `/api/instructors/${mona._id}`, admin, { email: 'mona.adel@guc.edu.eg' })).status, 200);
  });

  await t.test('the Administrator edits an office, and a missing instructor is 404', async () => {
    const updated = await call('PATCH', `/api/instructors/${mona._id}`, admin, { office: ' C7.111 ' });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.instructor.office, 'C7.111');
    assert.equal((await call('PATCH', `/api/instructors/${mona._id}`, admin, {})).status, 400);
    const missing = new mongoose.Types.ObjectId();
    assert.equal((await call('GET', `/api/instructors/${missing}`, admin)).status, 404);
    assert.equal((await call('PATCH', `/api/instructors/${missing}`, admin, { office: 'X' })).status, 404);
    assert.equal((await call('GET', '/api/instructors/not-an-id', admin)).status, 400);
    await Instructor.updateOne({ _id: mona._id }, { $set: { office: 'C7.110' } });
  });

  await t.test('the schedule shows each group\'s lecturer or TA, falling back to the course instructors', async () => {
    const { status, body } = await call('GET', '/api/schedules/me', student);
    assert.equal(status, 200);
    const groups = body.courses[0].groups;
    const staffOf = (type) => groups.find((group) => group.type === type).staff;
    assert.deepEqual(staffOf('Lecture'), [{ id: String(amr._id), fullName: 'Amr Fathy', email: 'amr.fathy@guc.edu.eg', office: 'C7.214', role: 'Lecturer' }]);
    assert.deepEqual(staffOf('Tutorial'), [{ id: String(mona._id), fullName: 'Mona Adel', email: 'mona.adel@guc.edu.eg', office: 'C7.110', role: 'TA' }]);
    assert.deepEqual(staffOf('Lab'), [{ id: String(amr._id), fullName: 'Amr Fathy', email: 'amr.fathy@guc.edu.eg', office: 'C7.214', role: 'Course instructor' }]);
    // The original names list is unchanged, for calendar sync and the other schedule views
    assert.deepEqual(groups.map((group) => group.instructors), [['Amr Fathy'], ['Amr Fathy'], ['Amr Fathy']]);
  });

  await t.test('staff who open the student\'s schedule see the same contacts', async () => {
    const { status, body } = await call('GET', '/api/schedules/students/64-10458', coordinator);
    assert.equal(status, 200);
    assert.equal(body.courses[0].groups.find((group) => group.type === 'Tutorial').staff[0].email, 'mona.adel@guc.edu.eg');
  });

  await t.test('the Administrator sets a group\'s teacher, and only real instructors are accepted', async () => {
    const path = `/api/course-offerings/${offering._id}/slots/${lab._id}`;
    const missing = String(new mongoose.Types.ObjectId());
    const rejected = await call('PATCH', path, admin, { instructorIds: [missing] });
    assert.equal(rejected.status, 404);
    assert.equal((await call('PATCH', path, admin, { instructorIds: [String(mona._id), String(mona._id)] })).status, 400);
    assert.equal((await call('PATCH', path, admin, { instructorIds: ['nope'] })).status, 400);
    assert.equal((await call('PATCH', path, coordinator, { instructorIds: [String(mona._id)] })).status, 403);
    const saved = await call('PATCH', path, admin, { instructorIds: [String(mona._id)] });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.slots.find((slot) => slot._id === String(lab._id)).instructorIds, [String(mona._id)]);
    const view = await call('GET', '/api/schedules/me', student);
    assert.equal(view.body.courses[0].groups.find((group) => group.type === 'Lab').staff[0].role, 'TA');
    // Clearing it falls back to the course instructors again
    const clearing = await call('PATCH', path, admin, { instructorIds: [] });
    assert.equal(clearing.status, 200, JSON.stringify(clearing.body));
    const cleared = await call('GET', '/api/schedules/me', student);
    assert.equal(cleared.body.courses[0].groups.find((group) => group.type === 'Lab').staff[0].role, 'Course instructor');
  });

  await t.test('a new group can be created with its TA', async () => {
    const added = await call('POST', `/api/course-offerings/${offering._id}/slots`, admin, {
      type: 'Tutorial', groupNumber: 2, lectureGroup: 1, maxCapacity: 30, instructorIds: [String(mona._id)],
      sessions: [{ day: 'Thursday', startTime: '10:00', endTime: '11:30', room: 'C7.204' }],
    });
    assert.equal(added.status, 201);
    const created = await Slot.findOne({ offeringId: offering._id, type: 'Tutorial', groupNumber: 2 }).lean();
    assert.deepEqual(created.instructorIds.map(String), [String(mona._id)]);
    const missing = await call('POST', `/api/course-offerings/${offering._id}/slots`, admin, {
      type: 'Tutorial', groupNumber: 3, lectureGroup: 1, maxCapacity: 30, instructorIds: [String(new mongoose.Types.ObjectId())],
      sessions: [{ day: 'Thursday', startTime: '12:00', endTime: '13:30', room: 'C7.205' }],
    });
    assert.equal(missing.status, 404);
    assert.equal(await Slot.countDocuments({ offeringId: offering._id, groupNumber: 3 }), 0);
  });

  await t.test('duplicating offerings into a new term keeps each group\'s teacher (Req 24)', async () => {
    const target = await AcademicTerm.create({
      season: 'Winter', academicYear: '2027/2028', termStart: new Date(Date.now() + 365 * DAY), termEnd: new Date(Date.now() + 485 * DAY),
      teachingStart: new Date(Date.now() + 365 * DAY), teachingEnd: new Date(Date.now() + 465 * DAY),
      advisingDeadline: new Date(Date.now() + 375 * DAY), swapDeadline: new Date(Date.now() + 385 * DAY), createdBy: admin._id,
    });
    const copied = await call('POST', '/api/course-offerings/duplicate', admin, { sourceAcademicYear: '2026/2027', sourceSeason: 'Winter', termId: String(target._id) });
    assert.equal(copied.status, 201, JSON.stringify(copied.body));
    const copy = await CourseOffering.findOne({ termId: target._id }).lean();
    const copiedTutorial = await Slot.findOne({ offeringId: copy._id, type: 'Tutorial', groupNumber: 1 }).lean();
    assert.deepEqual(copiedTutorial.instructorIds.map(String), [String(mona._id)]);
  });
});
