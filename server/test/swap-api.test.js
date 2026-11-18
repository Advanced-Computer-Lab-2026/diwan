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
import ScheduleTemplate from '../models/schedule-template.js';
import StudentSchedule from '../models/student-schedule.js';

// Req 34: a normal student sees the published groups (Group 1 · Tutorial T) of the same term with exactly the same courses
test('eligible swap groups API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('swap_groups_test'));
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (path, actor) => {
    const response = await fetch(`${base}${path}`, {
      headers: { Cookie: `token=${jwt.sign({ id: actor._id }, process.env.JWT_SECRET)}` },
    });
    return { status: response.status, body: await response.json() };
  };

  const passwordHash = 'not-used';
  const admin = await Admin.create({ fullName: 'Admin', email: 'admin@guc.edu.eg', passwordHash });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const makeStudent = (n, extra = {}) => ({
    fullName: `Student ${n}`, email: `student${n}@student.guc.edu.eg`, passwordHash,
    studentId: `64-${10000 + n}`, studentType: 'Normal', major: 'CS', currentSemester: 5, ...extra,
  });
  const [student, unassigned, advising] = await Student.create([
    makeStudent(1), makeStudent(2), makeStudent(3, { studentType: 'Advising' }),
  ]);

  const day = 86400000;
  const makeTerm = (season, start) => AcademicTerm.create({
    season, academicYear: '2026/2027', termStart: new Date(start), termEnd: new Date(start + 120 * day),
    teachingStart: new Date(start), teachingEnd: new Date(start + 100 * day),
    advisingDeadline: new Date(start + 10 * day), swapDeadline: new Date(start + 20 * day), createdBy: admin._id,
  });
  const term = await makeTerm('Winter', Date.now() - day);
  const nextTerm = await makeTerm('Spring', Date.now() + 200 * day);

  const instructor = await Instructor.create({ fullName: 'Dr. Test', email: 'instructor@guc.edu.eg' });
  const course = (code) => Course.create({
    code, name: `Course ${code}`, creditHours: 4, type: 'core',
    studyPlan: [{ major: 'CS', semester: 5 }], offeringSeasons: ['Winter'], createdBy: admin._id,
  });
  const [csen, math, dmet] = await Promise.all([course('CSEN 501'), course('MATH 501'), course('DMET 501')]);
  const offering = (courseDoc, termDoc = term) => CourseOffering.create({
    courseId: courseDoc._id, termId: termDoc._id, instructorIds: [instructor._id],
    eligibleGroups: [{ major: 'CS', semester: 5 }], isPublished: true, createdBy: admin._id,
  });
  const slot = (offeringDoc, type, groupNumber, dayName) => Slot.create({
    offeringId: offeringDoc._id, type, groupNumber, lectureGroup: type === 'Lecture' ? null : 1,
    sessions: [{ day: dayName, startTime: '08:30', endTime: '10:00', room: 'C7.01' }], maxCapacity: 30,
  });
  const [csenOffering, mathOffering, dmetOffering, nextOffering] = await Promise.all([
    offering(csen), offering(math), offering(dmet), offering(csen, nextTerm),
  ]);
  const csenLecture = await slot(csenOffering, 'Lecture', 1, 'Saturday');
  const mathLecture = await slot(mathOffering, 'Lecture', 1, 'Sunday');
  const dmetLecture = await slot(dmetOffering, 'Lecture', 1, 'Monday');
  const csenTutorials = [];
  for (const n of [1, 2, 3, 4, 5]) csenTutorials.push(await slot(csenOffering, 'Tutorial', n, 'Tuesday'));
  const nextLecture = await slot(nextOffering, 'Lecture', 1, 'Saturday');

  const template = (tutorialGroup, slots, extra = {}) => ScheduleTemplate.create({
    termId: term._id, major: 'CS', semester: 5, lectureGroup: 1, tutorialGroup, slotIds: slots.map((s) => s._id),
    isPublished: true, createdBy: coordinator._id, ...extra,
  });
  const mine = await template(1, [csenLecture, csenTutorials[0], mathLecture]);
  await template(2, [csenLecture, csenTutorials[1], mathLecture]); // same courses: eligible
  await template(3, [csenLecture, csenTutorials[2], mathLecture, dmetLecture]); // an extra course
  await template(4, [csenLecture, csenTutorials[3]]); // a missing course
  await template(5, [csenLecture, csenTutorials[4], mathLecture], { isPublished: false }); // not published
  await template(6, [nextLecture, mathLecture], { termId: nextTerm._id }); // another term
  await StudentSchedule.create({
    studentId: student._id, termId: term._id, templateId: mine._id, slotIds: mine.slotIds, status: 'Processed',
  });

  await t.test('lists only published groups of the same term with exactly the same courses', async () => {
    const { status, body } = await request('/api/swaps/eligible-groups', student);
    assert.equal(status, 200);
    assert.deepEqual(body.currentGroup, { major: 'CS', semester: 5, lectureGroup: 1, tutorialGroup: 1 });
    assert.deepEqual(body.groups.map((group) => [group.lectureGroup, group.tutorialGroup]), [[1, 2]]);
    const [group] = body.groups;
    assert.deepEqual(group.courses.map((c) => c.code), ['CSEN 501', 'MATH 501']);
    assert.deepEqual(group.calendar.map((entry) => `${entry.code} ${entry.type} ${entry.groupNumber}`),
      ['CSEN 501 Lecture 1', 'MATH 501 Lecture 1', 'CSEN 501 Tutorial 2']);
    assert.equal(group.totalCreditHours, 8);
  });

  await t.test('only normal students who are in a group', async () => {
    const none = await request('/api/swaps/eligible-groups', unassigned);
    assert.equal(none.status, 404);
    assert.match(none.body.message, /not in a group/);
    assert.equal((await request('/api/swaps/eligible-groups', advising)).status, 403);
    assert.equal((await request('/api/swaps/eligible-groups', coordinator)).status, 403);
  });
});
