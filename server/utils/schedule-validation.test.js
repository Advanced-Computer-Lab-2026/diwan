import test from 'node:test';
import assert from 'node:assert/strict';
import { findProcessBlockers, hasBlockingIssues, validateAdvisingSchedule } from './schedule-validation.js';

const session = (day, startTime, endTime) => ({ day, startTime, endTime, room: 'C7.01' });
const course = (id, code, extra = {}) => ({ _id: id, code, creditHours: 4, lectureHours: 2, tutorialHours: 2, labHours: 0, prerequisites: [], ...extra });

// A complete, valid draft: CSEN 401 (lecture + lab) and MATH 401 (lecture + tutorial)
const valid = () => ({
  courseIds: ['c1', 'c2'],
  slots: [
    { offeringId: 'o1', type: 'Lecture', groupNumber: 1, lectureGroup: null, sessions: [session('Sunday', '08:15', '09:45')], assignedCount: 10, maxCapacity: 100 },
    { offeringId: 'o1', type: 'Lab', groupNumber: 2, lectureGroup: 1, sessions: [session('Monday', '10:00', '11:30')], assignedCount: 5, maxCapacity: 20 },
    { offeringId: 'o2', type: 'Lecture', groupNumber: 1, lectureGroup: null, sessions: [session('Saturday', '08:15', '09:45')], assignedCount: 10, maxCapacity: 100 },
    { offeringId: 'o2', type: 'Tutorial', groupNumber: 3, lectureGroup: 1, sessions: [session('Tuesday', '10:00', '11:30')], assignedCount: 20, maxCapacity: 25 },
  ],
  courses: [course('c1', 'CSEN 401', { tutorialHours: 0, labHours: 2, prerequisites: ['p1'] }), course('c2', 'MATH 401')],
  offerings: [{ id: 'o1', courseId: 'c1', isPublished: true }, { id: 'o2', courseId: 'c2', isPublished: true }],
  offeredSlotTypes: new Map([['o1', new Set(['Lecture', 'Lab'])], ['o2', new Set(['Lecture', 'Tutorial'])]]),
  passedCourseIds: ['p1'],
  codeOf: new Map([['p1', 'CSEN 301']]),
  mandatory: [{ course: { id: 'c2', code: 'MATH 401' }, isOffered: true }],
  allowance: 8,
  activatedExtraHours: 0,
});

const messages = (input) => validateAdvisingSchedule(input).map((issue) => `${issue.category}${issue.blocking ? '' : ' (info)'}: ${issue.message}`);

test('a complete draft has no issues', () => {
  assert.deepEqual(validateAdvisingSchedule(valid()), []);
});

test('missing mandatory courses block when offered and inform when not', () => {
  const input = { ...valid(), mandatory: [
    { course: { id: 'm1', code: 'CSEN 301' }, isOffered: true },
    { course: { id: 'm2', code: 'MATH 301' }, isOffered: false },
  ] };
  assert.deepEqual(messages(input), [
    'Mandatory course: CSEN 301 is a mandatory course and is offered this term, but it is not in the draft',
    'Mandatory course (info): MATH 301 is a mandatory course but is not offered this term',
  ]);
});

test('every required lecture, tutorial and lab group must be assigned once, under the right lecture', () => {
  const missing = { ...valid(), slots: valid().slots.filter((slot) => slot.type !== 'Lab') };
  assert.match(messages(missing).join('\n'), /CSEN 401 has no lab group assigned/);

  const duplicate = valid();
  duplicate.slots.push({ ...duplicate.slots[3], groupNumber: 4, sessions: [session('Thursday', '10:00', '11:30')] });
  assert.match(messages(duplicate).join('\n'), /MATH 401 has 2 tutorial groups assigned/);

  const wrongLecture = valid();
  wrongLecture.slots[3] = { ...wrongLecture.slots[3], lectureGroup: 2 };
  assert.match(messages(wrongLecture).join('\n'), /MATH 401 Tutorial 3 belongs to Lecture 2, but Lecture 1 is assigned/);

  // An offering without labs cannot require one
  const noLabs = { ...valid(), offeredSlotTypes: new Map([['o1', new Set(['Lecture'])], ['o2', new Set(['Lecture', 'Tutorial'])]]) };
  noLabs.slots = noLabs.slots.filter((slot) => slot.type !== 'Lab');
  assert.deepEqual(validateAdvisingSchedule(noLabs), []);
});

test('slots of courses that are not in the draft are reported', () => {
  const input = { ...valid(), courseIds: ['c1'], mandatory: [] };
  assert.match(messages(input).join('\n'), /MATH 401 Lecture 1 is assigned but MATH 401 is not in the draft/);
});

test('prerequisites must be passed', () => {
  assert.deepEqual(messages({ ...valid(), passedCourseIds: [] }), ['Prerequisite: CSEN 401 needs CSEN 301 passed first']);
});

test('unpublished offerings, courses not offered and slots from another term block', () => {
  const unpublished = { ...valid(), offerings: [{ id: 'o1', courseId: 'c1', isPublished: false }, valid().offerings[1]] };
  assert.deepEqual(messages(unpublished), ['Unpublished offering: CSEN 401 is not published for this term']);

  const notOffered = { ...valid(), offerings: [valid().offerings[1]] };
  assert.match(messages(notOffered).join('\n'), /CSEN 401 has no offering in this term/);
  assert.match(messages(notOffered).join('\n'), /Unknown course Lecture 1 is not part of this term's offerings/);
});

test('timetable clashes between any two assigned groups block', () => {
  const input = valid();
  input.slots[3] = { ...input.slots[3], sessions: [session('Sunday', '09:00', '10:30')] };
  assert.deepEqual(messages(input), ['Clash: CSEN 401 Lecture 1 and MATH 401 Tutorial 3 both meet on Sunday at 08:15']);
});

test('over-capacity groups block', () => {
  const input = valid();
  input.slots[1] = { ...input.slots[1], assignedCount: 21 };
  assert.deepEqual(messages(input), ['Capacity: CSEN 401 Lab 2 has 21 students but only 20 seats']);
});

test('credit hours must fit the allowance plus paid or deferred extra hours', () => {
  assert.deepEqual(messages({ ...valid(), allowance: 6 }), ['Credit hours: The draft has 8 credit hours but the student may take 6']);
  assert.deepEqual(validateAdvisingSchedule({ ...valid(), allowance: 6, activatedExtraHours: 2 }), []);
  assert.match(messages({ ...valid(), allowance: 4, activatedExtraHours: 2 })[0], /may take 6 \(4 allowed \+ 2 paid or deferred extra hours\)/);
  assert.match(messages({ ...valid(), allowance: null })[0], /allowance is unknown/);
});

test('an empty draft is not complete', () => {
  const input = { ...valid(), courseIds: [], slots: [], mandatory: [] };
  assert.deepEqual(messages(input), ['Missing slot: The draft has no courses yet']);
  assert.equal(hasBlockingIssues(validateAdvisingSchedule(input)), true);
});

test('process blockers name each unresolved item', () => {
  assert.deepEqual(findProcessBlockers({}), []);
  assert.deepEqual(findProcessBlockers({ pendingSlotChanges: 1, pendingApprovals: 2, awaitingPaymentChoices: 1 }), [
    '1 slot-change request still pending',
    '2 requests still waiting for Coordinator approval',
    "1 approved extra-hours request still waiting for the student's payment choice",
  ]);
});

test('a group with one seat is described in the singular', () => {
  const input = valid();
  input.slots[1] = { ...input.slots[1], assignedCount: 2, maxCapacity: 1 };
  assert.deepEqual(messages(input), ['Capacity: CSEN 401 Lab 2 has 2 students but only 1 seat']);
});

test('an unpublished course still reports its prerequisites, but not its groups', () => {
  const input = {
    ...valid(),
    offerings: [{ id: 'o1', courseId: 'c1', isPublished: false }, valid().offerings[1]],
    slots: valid().slots.filter((slot) => slot.offeringId !== 'o1'),
    passedCourseIds: [],
  };
  assert.deepEqual(messages(input), [
    'Prerequisite: CSEN 401 needs CSEN 301 passed first',
    'Unpublished offering: CSEN 401 is not published for this term',
  ]);
});

test('a lab must belong to the lecture the student attends', () => {
  const input = valid();
  input.slots[1] = { ...input.slots[1], lectureGroup: 3 };
  assert.deepEqual(messages(input), ['Missing slot: CSEN 401 Lab 2 belongs to Lecture 3, but Lecture 1 is assigned']);
});

test('a lab-only course needs only its lab, which belongs to no lecture', () => {
  const input = valid();
  input.courseIds.push('c3');
  input.courses.push(course('c3', 'PHYSp 301', { creditHours: 2, lectureHours: 0, tutorialHours: 0, labHours: 2 }));
  input.offerings.push({ id: 'o3', courseId: 'c3', isPublished: true });
  input.offeredSlotTypes.set('o3', new Set(['Lab']));
  input.allowance = 10;
  assert.deepEqual(messages(input), ['Missing slot: PHYSp 301 has no lab group assigned']);
  input.slots.push({ offeringId: 'o3', type: 'Lab', groupNumber: 1, lectureGroup: null, sessions: [session('Thursday', '08:15', '09:45')], assignedCount: 1, maxCapacity: 20 });
  assert.deepEqual(validateAdvisingSchedule(input), []);
});

test('every pair of overlapping groups is reported, including later sessions of a group', () => {
  const input = valid();
  // A second session of MATH 401 Tutorial 3 overlaps two groups that also overlap each other
  input.slots[3] = { ...input.slots[3], sessions: [session('Tuesday', '10:00', '11:30'), session('Sunday', '08:30', '10:00')] };
  input.slots[1] = { ...input.slots[1], sessions: [session('Sunday', '09:00', '10:30')] };
  assert.deepEqual(messages(input), [
    'Clash: CSEN 401 Lecture 1 and CSEN 401 Lab 2 both meet on Sunday at 08:15',
    'Clash: CSEN 401 Lecture 1 and MATH 401 Tutorial 3 both meet on Sunday at 08:15',
    'Clash: CSEN 401 Lab 2 and MATH 401 Tutorial 3 both meet on Sunday at 09:00',
  ]);
});

test('meetings that only touch end to start do not clash', () => {
  const input = valid();
  input.slots[3] = { ...input.slots[3], sessions: [session('Sunday', '09:45', '11:15')] };
  assert.deepEqual(validateAdvisingSchedule(input), []);
});

test('the credit-hour limit itself is allowed', () => {
  assert.deepEqual(validateAdvisingSchedule({ ...valid(), allowance: 8 }), []);
  assert.deepEqual(validateAdvisingSchedule({ ...valid(), allowance: 5, activatedExtraHours: 3 }), []);
  assert.equal(validateAdvisingSchedule({ ...valid(), allowance: 5, activatedExtraHours: 2 }).length, 1);
});

test('notes alone do not block', () => {
  const input = { ...valid(), mandatory: [{ course: { id: 'm9', code: 'CPS 402' }, isOffered: false }] };
  const issues = validateAdvisingSchedule(input);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].blocking, false);
  assert.equal(hasBlockingIssues(issues), false);
});

test('issues are listed in the order of the validation categories', () => {
  const input = {
    ...valid(),
    allowance: 4,
    passedCourseIds: [],
    mandatory: [{ course: { id: 'm1', code: 'CSEN 301' }, isOffered: true }],
  };
  input.slots[1] = { ...input.slots[1], assignedCount: 30 };
  input.slots[3] = { ...input.slots[3], sessions: [session('Sunday', '08:15', '09:45')] };
  assert.deepEqual(validateAdvisingSchedule(input).map((issue) => issue.category), [
    'Mandatory course', 'Prerequisite', 'Clash', 'Capacity', 'Credit hours',
  ]);
});

test('process blockers use the plural for several items', () => {
  assert.deepEqual(findProcessBlockers({ pendingSlotChanges: 2, pendingApprovals: 1, awaitingPaymentChoices: 3 }), [
    '2 slot-change requests still pending',
    '1 request still waiting for Coordinator approval',
    "3 approved extra-hours requests still waiting for the student's payment choice",
  ]);
});
