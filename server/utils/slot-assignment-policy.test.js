import test from 'node:test';
import assert from 'node:assert/strict';
import { getSlotAssignmentPolicy, slotDefinitionToken } from './slot-assignment-policy.js';

const id = (number) => number.toString(16).padStart(24, '0');
const session = (day = 'Sunday', startTime = '08:00', endTime = '10:00') => ({ day, startTime, endTime, room: 'B1' });
const fixture = () => {
  const student = { _id: id(1), major: 'CS', currentSemester: 8, gpa: 2 };
  const term = { _id: id(2), season: 'Winter', advisingDeadline: new Date('2099-01-01') };
  const course = { _id: id(3), code: 'CSEN 301', name: 'Course', type: 'core', creditHours: 24,
    lectureHours: 2, tutorialHours: 2, labHours: 2, studyPlan: [{ major: 'CS', semester: 3 }],
    offeringSeasons: ['Winter'], prerequisites: [],
  };
  const offering = { _id: id(4), courseId: course._id, termId: term._id, isPublished: true, eligibleGroups: [{ major: 'CS', semester: 8 }] };
  const lecture = { _id: id(5), offeringId: offering._id, type: 'Lecture', groupNumber: 1, lectureGroup: null,
    sessions: [session()], maxCapacity: 1, assignedCount: 0,
  };
  const alternative = { ...lecture, _id: id(6), groupNumber: 2 };
  const tutorial = { ...lecture, _id: id(7), type: 'Tutorial', lectureGroup: 1, sessions: [session('Monday')] };
  const schedule = { _id: id(8), status: 'Draft', __v: 0, slotIds: [], courseIds: [course._id] };
  const context = { student, term, schedule, courses: [course], records: [], offerings: [offering],
    slots: [], courseIds: [course._id], transactionsSupported: true,
  };
  return { context, course, offering, groups: [lecture, alternative, tutorial], lecture, alternative, tutorial };
};
const policy = (f) => getSlotAssignmentPolicy(f.context, f.course, f.offering, f.groups);
const assign = (f, slots) => {
  f.context.schedule.slotIds = slots.map(({ _id }) => _id);
  f.context.slots = slots.map((slot) => ({ ...slot, assignedCount: 1, offeringReference: f.offering._id, offeringId: f.offering }));
  for (const slot of slots) slot.assignedCount = 1;
};

test('approved mandatory removals stop blocking other selected course slots', () => {
  const f = fixture();
  const failed = { ...f.course, _id: id(90), code: 'FAILED 101' };
  f.context.courses.push(failed);
  f.context.records.push({ courseId: failed._id, result: 'failed', academicYear: '2030/2031', season: 'Winter' });
  assert.equal(policy(f).groups[0].canAssign, false);
  f.context.removedCourseIds = [failed._id];
  assert.equal(policy(f).groups[0].canAssign, true);
  f.context.removedCourseIds = [f.course._id];
  assert.equal(policy(f).groups[0].canAssign, false);
});

test('slot definitions hash all confirmation metadata, but not seat counters or revisions', () => {
  const f = fixture();
  const token = slotDefinitionToken(f.lecture);
  assert.equal(slotDefinitionToken({ ...f.lecture, assignedCount: 1, __v: 42, updatedAt: new Date() }), token);
  for (const change of [
    { maxCapacity: 2 }, { type: 'Lab' }, { groupNumber: 2 }, { lectureGroup: 1 }, { offeringId: id(99) },
    { sessions: [session('Monday')] }, { sessions: [session('Sunday', '09:00', '11:00')] },
    { sessions: [{ ...session(), room: 'Other' }] }, { sessions: [session(), session('Tuesday')] },
  ]) assert.notEqual(slotDefinitionToken({ ...f.lecture, ...change }), token);
});

test('independent component policy permits equality and requires only the matching assigned parent', () => {
  const f = fixture();
  assert.equal(policy(f).groups[0].canAssign, true);
  assert.equal(policy(f).groups[2].canAssign, false);
  assign(f, [f.lecture]);
  const view = policy(f);
  assert.equal(view.groups[0].remainingCapacity, 0);
  assert.equal(view.groups[0].canRemove, true);
  assert.equal(view.groups[0].canAssign, false);
  assert.equal(view.groups[0].canChange, false);
  assert.equal(view.groups[1].currentSlotId, f.lecture._id);
  assert.equal(view.groups[1].canChange, true);
  assert.equal(view.groups[2].canAssign, true);
  f.context.slots[0].offeringId = { ...f.offering, _id: id(99) };
  assert.equal(policy(f).groups[2].canAssign, false, 'a same-number lecture in another offering is not the parent');
});

test('each required component exactly matches its current catalogue session count', () => {
  for (const [type, field] of [['Lecture', 'lectureHours'], ['Tutorial', 'tutorialHours'], ['Lab', 'labHours']]) {
    const f = fixture();
    const group = type === 'Lecture' ? f.lecture : { ...f.tutorial, type };
    if (type !== 'Lecture') assign(f, [f.lecture]);
    const view = () => getSlotAssignmentPolicy(f.context, f.course, f.offering, [group]).groups[0];
    assert.equal(view().canAssign, true);
    f.course[field] = 4;
    assert.equal(view().canAssign, false, 'a catalogue change invalidates the old one-session group');
    group.sessions = [session(type === 'Lecture' ? 'Sunday' : 'Monday'), session('Thursday')];
    assert.equal(view().canAssign, true);
    f.course[field] = 2;
    assert.equal(view().canAssign, false, 'extra sessions are also invalid');
    f.course[field] = 3;
    assert.equal(view().canAssign, false, 'fractional session counts cannot be assigned');
  }
});

test('null-parent child groups require a lecture-free course, even when a lecture is already assigned', () => {
  for (const type of ['Tutorial', 'Lab']) {
    const f = fixture();
    const group = { ...f.tutorial, type, lectureGroup: null };
    const view = () => getSlotAssignmentPolicy(f.context, f.course, f.offering, [group]).groups[0];
    assert.equal(view().canAssign, false);
    assign(f, [f.lecture]);
    assert.equal(view().canAssign, false);
    f.course.lectureHours = 0;
    f.context.slots = [];
    f.context.schedule.slotIds = [];
    assert.equal(view().canAssign, true);
  }
});

test('dependent children block only lecture replacement/removal, while child cleanup remains available', () => {
  const f = fixture();
  assign(f, [f.lecture, f.tutorial]);
  const view = policy(f);
  assert.equal(view.groups[0].canRemove, false);
  assert.equal(view.groups[1].canChange, false);
  assert.equal(view.groups[2].canRemove, true);
  f.context.student.gpa = null;
  f.course.creditHours = 100;
  f.offering.isPublished = false;
  assert.equal(policy(f).groups[2].canRemove, true);
  assert.equal(policy(f).groups[1].canChange, false);
});

test('orphan children permit only a compatible lecture repair, not an incompatible acquisition or later change', () => {
  for (const type of ['Tutorial', 'Lab']) {
    const f = fixture();
    f.tutorial.type = type;
    assign(f, [f.tutorial]);
    const view = policy(f);
    assert.equal(view.groups[0].currentSlotId, null);
    assert.equal(view.groups[0].canAssign, true);
    assert.equal(view.groups[1].currentSlotId, null);
    assert.equal(view.groups[1].canAssign, false);
    assert.match(view.groups[1].blockingReasons.join(' '), /incompatible Tutorial and Lab/);
    assert.equal(view.groups[2].canRemove, true);
    assign(f, [f.lecture, f.tutorial]);
    assert.equal(policy(f).groups[1].canChange, false, 'matching lecture repair does not relax the change policy');
  }
});

test('orphan children with conflicting, missing, invalid or unknown parents fail lecture acquisition closed', () => {
  for (const change of [{ lectureGroup: null }, { lectureGroup: 0 }, { lectureGroup: '1' }, { lectureGroup: 1.5 }, { type: 'Unknown' }]) {
    const f = fixture();
    Object.assign(f.tutorial, change);
    assign(f, [f.tutorial]);
    const view = policy(f);
    for (const group of view.groups.filter(({ type }) => type === 'Lecture')) {
      assert.equal(group.canAssign, false);
      assert.match(group.blockingReasons.join(' '), /incompatible Tutorial and Lab/);
    }
    if (change.lectureGroup === null) assert.equal(view.groups[2].canRemove, true);
  }
  const f = fixture();
  const lab = { ...f.tutorial, _id: id(90), type: 'Lab', lectureGroup: 2, sessions: [session('Tuesday')] };
  assign(f, [f.tutorial, lab]);
  assert.ok(policy(f).groups.filter(({ type }) => type === 'Lecture').every(({ canAssign }) => !canAssign));
});

test('bad assigned parent counters or timetable block child acquisition without blocking valid child cleanup', () => {
  for (const change of [
    { assignedCount: 0 }, { assignedCount: -1 }, { assignedCount: 0.5 }, { assignedCount: '1' },
    { assignedCount: 2 }, { maxCapacity: 0 }, { sessions: { broken: true } }, { sessions: [] },
  ]) {
    const f = fixture();
    const lab = { ...f.tutorial, _id: id(90), type: 'Lab', assignedCount: 0, sessions: [session('Tuesday')] };
    f.groups.push(lab);
    assign(f, [f.lecture, f.tutorial]);
    assert.equal(policy(f).groups[3].canAssign, true);
    Object.assign(f.lecture, change);
    Object.assign(f.context.slots[0], change);
    const view = policy(f);
    assert.equal(view.groups[3].canAssign, false);
    assert.ok(view.groups.every(({ canAssign, canChange }) => !canAssign && !canChange));
    assert.equal(view.groups[2].canRemove, true);
    assert.deepEqual(view.groups[2].removalBlockingReasons, []);
    assert.ok(view.blockingReasons.some((reason) => /invalid capacity counters|invalid timetable metadata/.test(reason)));
  }
});

test('multiple current groups have no sole currentSlotId and can be cleaned up without guessing', () => {
  const f = fixture();
  assign(f, [f.lecture, f.alternative]);
  for (const group of policy(f).groups.filter(({ type }) => type === 'Lecture')) {
    assert.equal(group.currentSlotId, null);
    assert.equal(group.canAssign, false);
    assert.equal(group.canChange, false);
    assert.equal(group.canRemove, true);
  }
});

test('malformed component or parent metadata cannot bypass dependent-child protection', () => {
  for (const change of [{ lectureGroup: '1' }, { type: 'Unknown', lectureGroup: null }, { lectureGroup: null }]) {
    const f = fixture();
    Object.assign(f.tutorial, change);
    assign(f, [f.lecture, f.tutorial]);
    const view = policy(f);
    assert.equal(view.groups[0].canRemove, false);
    assert.equal(view.groups[1].canChange, false);
    assert.equal(view.groups[2].canRemove, change.type !== 'Unknown' && change.lectureGroup === null);
  }
});

test('clashes include every session, ignore rooms and exclude the outgoing group on replacement', () => {
  const f = fixture();
  assign(f, [f.lecture]);
  assert.equal(policy(f).groups[1].canChange, true, 'replacement may overlap its outgoing group');
  const otherCourse = { ...f.course, _id: id(91), creditHours: 0 };
  f.context.courses.push(otherCourse);
  f.context.schedule.slotIds.push(id(92));
  f.context.slots.push({ ...f.tutorial, _id: id(92), assignedCount: 1,
    offeringId: { ...f.offering, _id: id(93), courseId: otherCourse._id }, sessions: [session('Wednesday')] });
  f.alternative.sessions.push({ ...session('Wednesday'), room: 'Other room' });
  f.course.lectureHours = 4;
  assert.equal(policy(f).groups[1].canChange, false);
  f.alternative.sessions[1] = session('Wednesday', '10:00', '12:00');
  assert.equal(policy(f).groups[1].canChange, true, 'adjacent sessions do not overlap');
});

test('malformed metadata fails assignment closed and cleanup counters never underflow', () => {
  const f = fixture();
  for (const fields of [
    { sessions: [] }, { sessions: [null] }, { sessions: [session(), session()] },
    { sessions: [{ ...session(), day: 'Friday' }] }, { sessions: [session('Sunday', '11:00', '10:00')] },
    { groupNumber: '1' }, { lectureGroup: 1 }, { maxCapacity: 0 }, { assignedCount: -1 }, { assignedCount: 0.5 },
  ]) {
    const view = getSlotAssignmentPolicy(f.context, f.course, f.offering, [{ ...f.lecture, ...fields }]);
    assert.equal(view.groups[0].canAssign, false);
  }
  assign(f, [f.lecture]);
  f.lecture.assignedCount = 0;
  assert.equal(policy(f).groups[0].canRemove, false);
});

test('malformed retained sessions block assignment without crashing or preventing safe cleanup', () => {
  for (const sessions of [{ broken: true }, 'bad', 7, null, [], [null], [{ ...session(), startTime: null }]]) {
    const f = fixture();
    const course = { ...f.course, _id: id(91), creditHours: 0 };
    const offering = { ...f.offering, _id: id(92), courseId: course._id };
    const raw = { ...f.lecture, _id: id(93), offeringId: offering._id, sessions, assignedCount: 1 };
    f.context.courses.push(course);
    f.context.courseIds.push(course._id);
    assign(f, [f.lecture]);
    f.context.slots.push({ ...raw, offeringId: offering, offeringReference: offering._id });
    f.context.schedule.slotIds.push(raw._id);
    const view = policy(f);
    assert.equal(view.groups[1].canChange, false);
    assert.equal(view.groups[0].canRemove, true, 'another course with broken sessions does not prevent cleanup');
    const broken = getSlotAssignmentPolicy(f.context, course, offering, [raw]).groups[0];
    assert.equal(broken.canRemove, true, 'a group with broken sessions can itself be removed safely');
    assert.equal(broken.canAssign, false);
    if (!Array.isArray(sessions)) assert.deepEqual(broken.sessions, []);
  }
});

test('raw selection markers count once, and malformed records or references never grant entitlement', () => {
  const f = fixture();
  f.context.schedule.courseIds = [f.course._id];
  assert.equal(policy(f).groups[0].canAssign, true);
  for (const ref of [null, 'bad', id(99)]) {
    f.context.schedule.courseIds = [f.course._id, ref];
    assert.equal(policy(f).groups[0].canAssign, false);
  }
  f.context.schedule.courseIds = [f.course._id];
  f.context.records.push({ courseId: f.course._id, academicYear: '2030/2031', season: 'Winter', result: 'waived' });
  assert.equal(policy(f).groups[0].canAssign, false);
});

test('policy does not mutate frozen inputs or alias reason/session arrays', () => {
  const f = fixture();
  const freeze = (value) => {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return;
    Object.freeze(value);
    Object.values(value).forEach(freeze);
  };
  freeze(f);
  const first = policy(f);
  first.groups[0].sessions[0].room = 'Changed DTO';
  first.groups[0].blockingReasons.push('Changed DTO');
  first.blockingReasons.push('Changed DTO');
  assert.equal(f.lecture.sessions[0].room, 'B1');
  assert.deepEqual(policy(f).groups[0].blockingReasons, []);
});

test('Req 76-77: the Lab number must equal the assigned Tutorial number, and the other way round', () => {
  const f = fixture();
  const tutorial8 = { ...f.tutorial, _id: id(20), groupNumber: 8, sessions: [session('Tuesday')] };
  const lab8 = { ...f.tutorial, _id: id(21), type: 'Lab', groupNumber: 8, sessions: [session('Wednesday')] };
  const lab1 = { ...lab8, _id: id(22), groupNumber: 1, sessions: [session('Thursday')] };
  f.groups = [f.lecture, tutorial8, lab8, lab1];
  assign(f, [f.lecture, tutorial8]);
  let view = policy(f);
  assert.equal(view.groups[2].canAssign, true, 'Lab 8 matches Tutorial 8');
  assert.equal(view.groups[3].canAssign, false, 'Lab 1 does not match Tutorial 8');
  assert.match(view.groups[3].blockingReasons.join(' '), /Tutorial 8 is assigned: the Tutorial and Lab must have the same number/);
  assign(f, [f.lecture, lab1]);
  view = policy(f);
  assert.equal(view.groups[1].canAssign, false, 'Tutorial 8 does not match Lab 1');
  assert.match(view.groups[1].blockingReasons.join(' '), /Lab 1 is assigned/);
  // Changing the Tutorial away from its Lab is blocked too: remove the Lab first
  const tutorial1 = { ...tutorial8, _id: id(23), groupNumber: 1, sessions: [session('Saturday')] };
  f.groups = [f.lecture, tutorial8, lab8, tutorial1];
  assign(f, [f.lecture, tutorial8, lab8]);
  view = policy(f);
  assert.equal(view.groups[3].canChange, false);
  assert.match(view.groups[3].blockingReasons.join(' '), /Lab 8 is assigned/);
});
