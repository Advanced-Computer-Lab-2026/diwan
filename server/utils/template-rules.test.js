import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { buildStudyGroupSchedule, groupName } from './template-rules.js';

const id = () => new mongoose.Types.ObjectId();
const PERIODS = { 1: ['08:15', '09:45'], 2: ['10:00', '11:30'], 3: ['11:45', '13:15'], 4: ['13:45', '15:15'] };
const at = (day, period) => [{ day, startTime: PERIODS[period][0], endTime: PERIODS[period][1], room: 'C1' }];
const offering = (code, hours) => ({ _id: id(), courseId: { code, lectureHours: 2, tutorialHours: 2, labHours: 0, ...hours } });
const slot = (offer, type, groupNumber, lectureGroup, sessions) => ({ _id: id(), offeringId: offer._id, type, groupNumber, lectureGroup, sessions });

// Lecture 1 has Tutorials 6 and 8, Lecture 2 has Tutorial 22. CSEN 501 also has labs, numbered like the tutorials
const csen = offering('CSEN 501', { labHours: 2 });
const math = offering('MATH 501');
const slots = [
  slot(csen, 'Lecture', 1, null, at('Saturday', 1)),
  slot(csen, 'Lecture', 2, null, at('Sunday', 1)),
  slot(csen, 'Tutorial', 6, 1, at('Monday', 1)),
  slot(csen, 'Tutorial', 8, 1, at('Monday', 2)),
  slot(csen, 'Lab', 6, 1, at('Tuesday', 1)),
  slot(csen, 'Lab', 8, 1, at('Tuesday', 2)),
  slot(csen, 'Tutorial', 22, 2, at('Monday', 3)),
  slot(csen, 'Lab', 22, 2, at('Tuesday', 3)),
  slot(math, 'Lecture', 1, null, at('Wednesday', 1)),
  slot(math, 'Lecture', 2, null, at('Thursday', 1)),
  slot(math, 'Tutorial', 6, 1, at('Wednesday', 2)),
  slot(math, 'Tutorial', 8, 1, at('Wednesday', 3)),
  slot(math, 'Tutorial', 22, 2, at('Thursday', 2)),
];
const build = (tutorialGroup) => buildStudyGroupSchedule({ offerings: [csen, math], slots, tutorialGroup });
const names = (result) => result.slots.map((s) => `${s.type} ${s.groupNumber}`).sort();

test('Tutorials 8 and 6 are in Group 1, Tutorial 22 is in Group 2', () => {
  const eight = build(8);
  assert.deepEqual(eight.problems, []);
  assert.equal(eight.lectureGroup, 1);
  assert.deepEqual(names(eight), ['Lab 8', 'Lecture 1', 'Lecture 1', 'Tutorial 8', 'Tutorial 8']);
  assert.equal(build(6).lectureGroup, 1);
  const twentyTwo = build(22);
  assert.deepEqual(twentyTwo.problems, []);
  assert.equal(twentyTwo.lectureGroup, 2);
  assert.deepEqual(names(twentyTwo), ['Lab 22', 'Lecture 2', 'Lecture 2', 'Tutorial 22', 'Tutorial 22']);
});

test('a tutorial in different lecture groups across courses is a problem', () => {
  const wrong = slots.map((s) => (s.offeringId === math._id && s.type === 'Tutorial' && s.groupNumber === 8 ? { ...s, lectureGroup: 2 } : s));
  const result = buildStudyGroupSchedule({ offerings: [csen, math], slots: wrong, tutorialGroup: 8 });
  assert.equal(result.lectureGroup, null);
  assert.match(result.problems.join(' '), /Tutorial 8 belongs to different lecture groups/);
});

test('a lecture-only course with two lectures follows the group of the other courses', () => {
  const huma = offering('HUMA 501', { tutorialHours: 0 });
  const withHuma = [...slots, slot(huma, 'Lecture', 1, null, at('Saturday', 4)), slot(huma, 'Lecture', 2, null, at('Sunday', 4))];
  const result = buildStudyGroupSchedule({ offerings: [csen, math, huma], slots: withHuma, tutorialGroup: 22 });
  assert.deepEqual(result.problems, []);
  assert.ok(result.slots.some((s) => s.offeringId === huma._id && s.type === 'Lecture' && s.groupNumber === 2));
});

test('a lecture-only course with one lecture is shared by every group', () => {
  const huma = offering('HUMA 501', { tutorialHours: 0 });
  const withHuma = [...slots, slot(huma, 'Lecture', 1, null, at('Saturday', 4))];
  const result = buildStudyGroupSchedule({ offerings: [csen, math, huma], slots: withHuma, tutorialGroup: 22 });
  assert.deepEqual(result.problems, []);
  assert.equal(result.lectureGroup, 2);
  assert.ok(result.slots.some((s) => s.offeringId === huma._id && s.groupNumber === 1));
});

test('a missing tutorial or lab is reported', () => {
  const problems = build(9).problems.join(' ');
  assert.match(problems, /CSEN 501 has no Tutorial 9/);
  assert.match(problems, /CSEN 501 has no Lab 9/);
});

test('groupName shows the lecture group and the tutorial', () => {
  assert.equal(groupName({ lectureGroup: 1, tutorialGroup: 8 }), 'Group 1 · Tutorial 8');
  assert.equal(groupName({ lectureGroup: null, tutorialGroup: 8 }), 'Tutorial 8');
});
