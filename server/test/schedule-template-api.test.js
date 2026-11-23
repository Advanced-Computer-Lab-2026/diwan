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
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import Notification from '../models/notification.js';
import Slot from '../models/slot.js';
import ScheduleTemplate from '../models/schedule-template.js';

// Reqs 28-30: GUC groups. Group N is lecture group N; a template is Group L · Tutorial T,
// and the server works out L from the tutorial (Tutorial 8 -> Group 1, Tutorial 22 -> Group 2)
test('schedule templates by lecture group and tutorial', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('schedule_templates_test'));
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (method, path, actor, body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(actor && { Cookie: `token=${jwt.sign({ id: actor._id }, process.env.JWT_SECRET)}` }),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json() };
  };

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const advisor = await Advisor.create({
    fullName: 'Advisor', email: 'advisor@guc.edu.eg', passwordHash, inAdvisingSystem: true,
  });
  const student = await Student.create({
    fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg', passwordHash, studentId: '64-10001',
    studentType: 'Normal', major: 'CS', currentSemester: 5, isActive: true,
  });

  const day = 86400000;
  const term = await AcademicTerm.create({
    season: 'Winter', academicYear: '2026/2027', termStart: new Date(Date.now() - day), termEnd: new Date(Date.now() + 120 * day),
    teachingStart: new Date(Date.now() - day), teachingEnd: new Date(Date.now() + 100 * day),
    advisingDeadline: new Date(Date.now() + 10 * day), swapDeadline: new Date(Date.now() + 20 * day), createdBy: admin._id,
  });
  const instructor = await Instructor.create({ fullName: 'Dr. Test', email: 'instructor@guc.edu.eg' });
  const course = (code) => Course.create({
    code, name: `Course ${code}`, creditHours: 4, type: 'core', lectureHours: 2, tutorialHours: 2, labHours: 0,
    studyPlan: [{ major: 'CS', semester: 5 }], offeringSeasons: ['Winter'], createdBy: admin._id,
  });
  const [csen, math] = await Promise.all([course('CSEN 501'), course('MATH 501')]);
  const offering = (courseDoc) => CourseOffering.create({
    courseId: courseDoc._id, termId: term._id, instructorIds: [instructor._id],
    eligibleGroups: [{ major: 'CS', semester: 5 }], isPublished: true, createdBy: admin._id,
  });
  const [csenOffering, mathOffering] = await Promise.all([offering(csen), offering(math)]);
  const slot = (offeringDoc, type, groupNumber, lectureGroup, dayName, startTime) => Slot.create({
    offeringId: offeringDoc._id, type, groupNumber, lectureGroup,
    sessions: [{ day: dayName, startTime, endTime: `${String(Number(startTime.slice(0, 2)) + 1).padStart(2, '0')}:30`, room: 'C7.01' }],
    maxCapacity: 30,
  });
  // Lecture 1 has Tutorials 1 and 8; Lecture 2 has Tutorial 22, in both courses
  for (const [offeringDoc, dayName] of [[csenOffering, 'Saturday'], [mathOffering, 'Sunday']]) {
    await slot(offeringDoc, 'Lecture', 1, null, dayName, '08:15');
    await slot(offeringDoc, 'Lecture', 2, null, dayName, '10:00');
    await slot(offeringDoc, 'Tutorial', 1, 1, dayName, '11:45');
    await slot(offeringDoc, 'Tutorial', 8, 1, dayName, '13:45');
    await slot(offeringDoc, 'Tutorial', 22, 2, dayName, '15:45');
  }
  const query = `termId=${term._id}&major=CS&semester=5`;

  // Reqs 28-29: only a Coordinator creates or updates templates
  await t.test('create, publish and refresh refuse other roles', async () => {
    const body = { termId: String(term._id), major: 'CS', semester: 5, tutorialGroup: 22 };
    assert.equal((await request('POST', '/api/schedule-templates', null, body)).status, 401);
    assert.equal((await request('POST', '/api/schedule-templates', admin, body)).status, 403);
    assert.equal((await request('POST', '/api/schedule-templates', advisor, body)).status, 403);
    assert.equal((await request('POST', '/api/schedule-templates', student, body)).status, 403);

    const created = await request('POST', '/api/schedule-templates', coordinator, {
      termId: String(term._id), major: 'CS', semester: 5, tutorialGroup: 8,
    });
    assert.equal(created.status, 201);
    const id = created.body._id;
    assert.equal((await request('PATCH', `/api/schedule-templates/${id}`, null, { isPublished: true })).status, 401);
    assert.equal((await request('PATCH', `/api/schedule-templates/${id}`, admin, { isPublished: true })).status, 403);
    assert.equal((await request('PATCH', `/api/schedule-templates/${id}`, student, { isPublished: true })).status, 403);
    assert.equal((await request('POST', `/api/schedule-templates/${id}/refresh`, advisor)).status, 403);
    await ScheduleTemplate.deleteOne({ _id: id });
  });

  await t.test('lists each tutorial with its lecture group, Group 1 first', async () => {
    const { status, body } = await request('GET', `/api/schedule-templates/groups?${query}`, coordinator);
    assert.equal(status, 200);
    assert.deepEqual(body.map(({ lectureGroup, tutorialGroup }) => [lectureGroup, tutorialGroup]), [[1, 1], [1, 8], [2, 22]]);
  });

  await t.test('the preview works out the lecture group from the tutorial', async () => {
    const { status, body } = await request('GET', `/api/schedule-templates/preview?${query}&tutorialGroup=22`, coordinator);
    assert.equal(status, 200);
    assert.equal(body.lectureGroup, 2);
    assert.deepEqual(body.problems, []);
    assert.deepEqual(body.slots.map((s) => `${s.code} ${s.type} ${s.groupNumber}`).sort(),
      ['CSEN 501 Lecture 2', 'CSEN 501 Tutorial 22', 'MATH 501 Lecture 2', 'MATH 501 Tutorial 22']);
  });

  let group2;
  await t.test('creates Group 2 · Tutorial 22, ignoring a lecture group sent by the client', async () => {
    const body = { termId: String(term._id), major: 'CS', semester: 5, tutorialGroup: 22, lectureGroup: 99 };
    const created = await request('POST', '/api/schedule-templates', coordinator, body);
    assert.equal(created.status, 201);
    assert.equal(created.body.lectureGroup, 2);
    assert.equal(created.body.tutorialGroup, 22);
    group2 = created.body;
    const again = await request('POST', '/api/schedule-templates', coordinator, body);
    assert.equal(again.status, 409);
    assert.match(again.body.message, /CS semester 5, Group 2 · Tutorial 22 already has a template/);
  });

  await t.test('assigning a student names the group in the notification', async () => {
    assert.equal((await request('PATCH', `/api/schedule-templates/${group2._id}`, coordinator, { isPublished: true })).status, 200);
    const { status, body } = await request('POST', `/api/schedule-templates/${group2._id}/students`, coordinator, { studentIds: [String(student._id)] });
    assert.equal(status, 200);
    assert.equal(body[0].message, 'Sara Ali assigned to Group 2 · Tutorial 22');
    const notification = await Notification.findOne({ userId: student._id });
    assert.match(notification.message, /You were assigned to CS semester 5, Group 2 · Tutorial 22/);
    const students = await request('GET', `/api/schedule-templates/${group2._id}/students`, coordinator);
    assert.deepEqual(students.body.map(({ lectureGroup, tutorialGroup }) => [lectureGroup, tutorialGroup]), [[2, 22]]);
  });

  await t.test('a tutorial in different lecture groups across courses cannot be saved', async () => {
    await Slot.updateOne({ offeringId: mathOffering._id, type: 'Tutorial', groupNumber: 8 }, { $set: { lectureGroup: 2 } });
    const preview = await request('GET', `/api/schedule-templates/preview?${query}&tutorialGroup=8`, coordinator);
    assert.equal(preview.body.lectureGroup, null);
    assert.match(preview.body.problems.join(' '), /Tutorial 8 belongs to different lecture groups/);
    const created = await request('POST', '/api/schedule-templates', coordinator, { termId: String(term._id), major: 'CS', semester: 5, tutorialGroup: 8 });
    assert.equal(created.status, 400);
    await Slot.updateOne({ offeringId: mathOffering._id, type: 'Tutorial', groupNumber: 8 }, { $set: { lectureGroup: 1 } });
  });

  await t.test('Req 29: refresh is refused when the tutorial moved to another lecture group', async () => {
    const created = await request('POST', '/api/schedule-templates', coordinator, { termId: String(term._id), major: 'CS', semester: 5, tutorialGroup: 1 });
    assert.equal(created.body.lectureGroup, 1);
    await Slot.updateMany({ type: 'Tutorial', groupNumber: 1 }, { $set: { lectureGroup: 2 } });
    const refreshed = await request('POST', `/api/schedule-templates/${created.body._id}/refresh`, coordinator);
    assert.equal(refreshed.status, 400);
    assert.match(refreshed.body.errors.join(' '), /Tutorial 1 now belongs to Lecture 2, not Lecture 1/);
    assert.equal((await ScheduleTemplate.findById(created.body._id)).lectureGroup, 1);
  });
});
