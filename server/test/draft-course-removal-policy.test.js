import test from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { getDraftCoursePolicy } from '../utils/draft-course-policy.js';
import { getDraftCourseRemovalPolicy } from '../utils/draft-course-removal-policy.js';

const course = (code = 'CSEN 301', overrides = {}) => ({
  _id: new Types.ObjectId(), code, name: code, creditHours: 4, ...overrides,
});
const record = (courseId, result, academicYear = '2025/2026', season = 'Winter') => ({
  courseId, result, academicYear, season,
});
const context = (courses = [course()], overrides = {}) => ({
  term: { _id: new Types.ObjectId(), advisingDeadline: new Date('2099-12-31T00:00:00Z') },
  schedule: { status: 'Draft', __v: 0, selectedCourseIds: courses.map(({ _id }) => _id), slotIds: [] },
  courses, records: [], slots: [], ...overrides,
});
const slot = (input, courseId, overrides = {}) => ({
  _id: new Types.ObjectId(),
  offeringId: { _id: new Types.ObjectId(), courseId, termId: input.term._id },
  assignedCount: 1, maxCapacity: 30, type: 'Lecture', ...overrides,
});
const withSlots = (input, slots, overrides = {}) => ({
  ...input, slots, schedule: { ...input.schedule, slotIds: slots.map(({ _id }) => _id) }, ...overrides,
});
const assertBaseBlocked = (actual, pattern) => {
  assert.equal(actual.draft.canRemove, false);
  assert.ok(actual.draft.removalBlockingReasons.some((reason) => pattern.test(reason)));
  assert.equal(new Set(actual.draft.removalBlockingReasons).size, actual.draft.removalBlockingReasons.length);
  for (const selected of actual.selectedCourses) {
    assert.equal(selected.canRemove, false);
    assert.ok(actual.draft.removalBlockingReasons.every((reason) => selected.blockingReasons.includes(reason)));
  }
};
const assertRowBlocked = (row, pattern) => {
  assert.equal(row.canRemove, false);
  assert.ok(row.blockingReasons.some((reason) => pattern.test(reason)));
  assert.equal(new Set(row.blockingReasons).size, row.blockingReasons.length);
};

test('returns exactly the removal DTO, including an empty but editable draft', () => {
  const input = context();
  assert.deepEqual(getDraftCourseRemovalPolicy(input), {
    selectedCourses: [{
      id: String(input.courses[0]._id), code: 'CSEN 301', name: 'CSEN 301', creditHours: 4,
      explicitlySelected: true, assignedSlotCount: 0, mandatory: false, canRemove: true, blockingReasons: [],
    }],
    selectionIssues: [], draft: { canRemove: true, removalBlockingReasons: [] },
  });
  assert.deepEqual(getDraftCourseRemovalPolicy(context([])), {
    selectedCourses: [], selectionIssues: [], draft: { canRemove: true, removalBlockingReasons: [] },
  });
});

test('cleanup stays available when GPA, semester, budget, mandatory-other, eligibility and project finance block addition', () => {
  const selected = course('CSEN 301', { creditHours: 100, prerequisites: [new Types.ObjectId()] });
  const mandatoryOther = course('CSEN 101');
  const input = context([selected, mandatoryOther]);
  input.schedule.selectedCourseIds = [selected._id];
  input.records = [record(mandatoryOther._id, 'failed')];
  input.schedule.bachelorProject = { selectedBy: new Types.ObjectId(), selectedAt: new Date() };
  const additions = [
    { student: { currentSemester: 3, gpa: null } },
    { student: { currentSemester: 1, gpa: 2 } },
    { student: { currentSemester: 3, gpa: 2 } },
    { student: { currentSemester: 3, gpa: 2 }, eligibility: { courses: [], unavailableReasons: ['Missing prerequisites.'] } },
  ];
  for (const overrides of additions) {
    const addition = getDraftCoursePolicy({
      ...input, selectedCourseIds: [selected._id], eligibility: { courses: [], unavailableReasons: [] }, ...overrides,
    });
    assert.equal(addition.draft.canAdd, false);
    const actual = getDraftCourseRemovalPolicy({ ...input, ...overrides });
    assert.deepEqual(actual.draft, { canRemove: true, removalBlockingReasons: [] });
    assert.equal(actual.selectedCourses[0].canRemove, true);
    assert.deepEqual(Object.keys(actual), ['selectedCourses', 'selectionIssues', 'draft']);
    assert.equal('refund' in actual, false);
  }
});

test('latest year and makeup season decide mandatory status without invented removal approvals', () => {
  const courses = ['CSEN 101', 'CSEN 102', 'CSEN 103', 'CSEN 104', 'CSEN 105', 'CSEN 106'].map((code) => course(code));
  const [failed, unattended, recovered, current, noAttempt, makeupRecovered] = courses;
  const input = context(courses, { records: [
    record(failed._id, 'passed', '2025/2026', 'Summer'),
    record(failed._id, 'failed', '2025/2026', 'Makeup 2'),
    record(failed._id, 'passed', '2025/2026', 'Makeup 1'),
    record(unattended._id, 'unattended', '2026/2027', 'Winter'),
    record(unattended._id, 'passed', '2025/2026', 'Makeup 2'),
    record(recovered._id, 'passed', '2026/2027', 'Winter'),
    record(recovered._id, 'failed', '2025/2026', 'Makeup 2'),
    record(current._id, 'failed'), record(current._id, 'current', '2025/2026', 'Spring'),
    record(makeupRecovered._id, 'passed', '2025/2026', 'Makeup 2'),
    record(makeupRecovered._id, 'unattended', '2025/2026', 'Makeup 1'),
  ] });
  input.schedule.approvedMandatoryRemovals = [failed._id, unattended._id];
  const actual = getDraftCourseRemovalPolicy(input);
  assert.equal(actual.draft.canRemove, true);
  assert.deepEqual(actual.selectedCourses.map(({ mandatory }) => mandatory), [true, true, false, false, false, false]);
  actual.selectedCourses.slice(0, 2).forEach((row) => assertRowBlocked(row, /Mandatory.*failed or unattended/));
  for (const entry of [recovered, current, noAttempt, makeupRecovered]) {
    assert.equal(actual.selectedCourses.find(({ id }) => id === String(entry._id)).canRemove, true);
  }
});

test('valid orphan IDs remain removable rows with null catalogue fields, but still obey raw mandatory records', () => {
  const known = course();
  const orphan = new Types.ObjectId();
  const input = context([known]);
  input.schedule.selectedCourseIds.push(orphan, new Types.ObjectId(String(orphan)));
  const actual = getDraftCourseRemovalPolicy(input);
  assert.deepEqual(actual.selectedCourses[1], {
    id: String(orphan), code: null, name: null, creditHours: null,
    explicitlySelected: true, assignedSlotCount: 0, mandatory: false, canRemove: true, blockingReasons: [],
  });
  assert.equal(actual.draft.canRemove, true);
  assert.ok(actual.selectionIssues.some((reason) => /catalogue/.test(reason)));
  for (const result of ['failed', 'unattended']) {
    const blocked = getDraftCourseRemovalPolicy({ ...input, records: [record(orphan, result)] });
    assertRowBlocked(blocked.selectedCourses[1], /Mandatory/);
    assert.equal(blocked.selectedCourses[1].mandatory, true);
    assert.equal(blocked.selectedCourses[0].canRemove, true);
  }
});

test('unions explicit and slot-only courses and deduplicates raw IDs and repeated slots, not teaching sessions', () => {
  const courses = [course('CSEN 301'), course('CSEN 302'), course('CSEN 303')];
  const input = context(courses, { transactionsSupported: true });
  input.schedule.selectedCourseIds = [courses[0]._id, new Types.ObjectId(String(courses[0]._id)),
    String(courses[0]._id).toUpperCase(), courses[1]._id];
  const lecture = slot(input, courses[0]._id, { sessions: [{}, {}, {}] });
  const tutorial = slot(input, courses[0]._id, { type: 'Tutorial' });
  const lab = slot(input, courses[2]._id, { type: 'Lab' });
  const assigned = withSlots(input, [lecture, tutorial, lab]);
  assigned.schedule.slotIds.push(new Types.ObjectId(String(lecture._id)), String(lab._id));
  const actual = getDraftCourseRemovalPolicy(assigned);
  assert.deepEqual(actual.selectionIssues, []);
  assert.deepEqual(actual.selectedCourses.map(({ id, explicitlySelected, assignedSlotCount, canRemove }) =>
    ({ id, explicitlySelected, assignedSlotCount, canRemove })), [
    { id: String(courses[0]._id), explicitlySelected: true, assignedSlotCount: 2, canRemove: true },
    { id: String(courses[1]._id), explicitlySelected: true, assignedSlotCount: 0, canRemove: true },
    { id: String(courses[2]._id), explicitlySelected: false, assignedSlotCount: 1, canRemove: true },
  ]);
});

test('malformed explicit references report issues without fabricating rows or blocking unrelated cleanup', () => {
  const input = context();
  input.schedule.selectedCourseIds.push(null, undefined, '', ' ', 'not-an-id', 'g'.repeat(24),
    'a'.repeat(12), 123, {}, { _id: input.courses[0]._id }, [input.courses[0]._id]);
  const actual = getDraftCourseRemovalPolicy(input);
  assert.equal(actual.selectedCourses.length, 1);
  assert.equal(actual.selectedCourses[0].canRemove, true);
  assert.equal(actual.draft.canRemove, true);
  assert.ok(actual.selectionIssues.some((reason) => /explicit course reference/.test(reason)));
  assert.equal(actual.selectionIssues.length, new Set(actual.selectionIssues).size);
});

test('missing and malformed stored slot references globally block even otherwise slotless cleanup', () => {
  const input = context();
  for (const ref of [new Types.ObjectId(), null, undefined, '', 'invalid', {}]) {
    const actual = getDraftCourseRemovalPolicy({ ...input, schedule: { ...input.schedule, slotIds: [ref, ref] } });
    assertBaseBlocked(actual, /slot.*missing|invalid slot reference/);
    assert.ok(actual.selectionIssues.some((reason) => /ownership cannot be determined/.test(reason)));
    assert.equal(actual.selectedCourses[0].assignedSlotCount, 0);
  }
});

test('missing offerings and invalid raw course references globally block without guessing course ownership', () => {
  const input = context();
  for (const offeringId of [null, undefined, new Types.ObjectId(), {},
    ...[null, undefined, '', 'invalid', { _id: input.courses[0]._id }].map((courseId) => ({
      _id: new Types.ObjectId(), courseId, termId: input.term._id,
    }))]) {
    const actual = getDraftCourseRemovalPolicy(withSlots(input, [slot(input, null, { offeringId })]));
    assertBaseBlocked(actual, /offering reference|course reference/);
    assert.ok(actual.selectionIssues.length > 0);
    assert.equal(actual.selectedCourses.length, 1);
    assert.equal(actual.selectedCourses[0].assignedSlotCount, 0);
  }
});

test('wrong-term known slot courses stay visible while all removal is globally blocked', () => {
  const selected = course('CSEN 301');
  const slotOnly = course('CSEN 302');
  const orphan = new Types.ObjectId();
  const input = context([selected, slotOnly], { transactionsSupported: true });
  input.schedule.selectedCourseIds = [selected._id];
  const wrongTerm = new Types.ObjectId();
  const slots = [slotOnly._id, orphan].map((courseId) => slot(input, courseId, {
    offeringId: { _id: new Types.ObjectId(), courseId, termId: wrongTerm },
  }));
  const actual = getDraftCourseRemovalPolicy(withSlots(input, slots));
  assertBaseBlocked(actual, /term reference/);
  assert.deepEqual(actual.selectedCourses.map(({ id }) => id), [String(selected._id), String(slotOnly._id), String(orphan)]);
  assert.deepEqual(actual.selectedCourses.map(({ assignedSlotCount }) => assignedSlotCount), [0, 1, 1]);
  assert.deepEqual(actual.selectedCourses.map(({ explicitlySelected }) => explicitlySelected), [true, false, false]);
  for (const termId of [null, undefined, 'invalid']) {
    const bad = slot(input, selected._id, { offeringId: { _id: new Types.ObjectId(), courseId: selected._id, termId } });
    assertBaseBlocked(getDraftCourseRemovalPolicy(withSlots(input, [bad])), /term reference/);
  }
});

test('unknown or malformed latest results block only that row with an indeterminate mandatory status', () => {
  const courses = [course('CSEN 301'), course('CSEN 302')];
  const input = context(courses);
  for (const result of [undefined, null, '', 'Passed', 'waived', 0, {}, ['passed']]) {
    const actual = getDraftCourseRemovalPolicy({ ...input, records: [
      record(courses[0]._id, 'passed'), record(courses[0]._id, result, '2026/2027'),
    ] });
    assert.equal(actual.draft.canRemove, true);
    assert.equal(actual.selectedCourses[0].mandatory, null);
    assertRowBlocked(actual.selectedCourses[0], /latest.*result.*mandatory status cannot be determined/i);
    assert.equal(actual.selectedCourses[1].mandatory, false);
    assert.equal(actual.selectedCourses[1].canRemove, true);
  }
  const recovered = getDraftCourseRemovalPolicy({ ...input, records: [
    record(courses[0]._id, null), record(courses[0]._id, 'passed', '2026/2027'),
    null, record(null, 'failed'), record(new Types.ObjectId(), 'failed'),
  ] });
  assert.ok(recovered.selectedCourses.every(({ canRemove, mandatory }) => canRemove && mandatory === false));
});

test('invalid catalogue summaries and credit hours are nullable, never removal gates', () => {
  const input = context();
  for (const value of [undefined, null, '', ' ', 4, {}, []]) {
    const invalid = { ...input.courses[0], code: value, name: value };
    const actual = getDraftCourseRemovalPolicy({ ...input, courses: [invalid] });
    assert.equal(actual.selectedCourses[0].code, typeof value === 'string' && value.trim() ? value : null);
    assert.equal(actual.selectedCourses[0].name, typeof value === 'string' && value.trim() ? value : null);
    assert.equal(actual.selectedCourses[0].canRemove, true);
  }
  for (const creditHours of [undefined, null, '4', -1, NaN, Infinity, -Infinity]) {
    const actual = getDraftCourseRemovalPolicy({ ...input, courses: [{ ...input.courses[0], creditHours }] });
    assert.equal(actual.selectedCourses[0].creditHours, null);
    assert.deepEqual(actual.selectedCourses[0].blockingReasons, []);
    assert.equal(actual.draft.canRemove, true);
  }
  for (const creditHours of [0, 0.5, 1e308]) {
    assert.equal(getDraftCourseRemovalPolicy({ ...input, courses: [{ ...input.courses[0], creditHours }] })
      .selectedCourses[0].creditHours, creditHours);
  }
});

test('invalid slot counters block only their course, including unsafe, nonnumeric and over-capacity values', () => {
  const courses = [course('CSEN 301'), course('CSEN 302')];
  const input = context(courses, { transactionsSupported: true });
  for (const field of ['assignedCount', 'maxCapacity']) {
    for (const value of [undefined, null, '1', 0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      const actual = getDraftCourseRemovalPolicy(withSlots(input, [slot(input, courses[0]._id, { [field]: value })]));
      assert.equal(actual.draft.canRemove, true);
      assert.deepEqual(actual.draft.removalBlockingReasons, []);
      assertRowBlocked(actual.selectedCourses[0], /capacity counters/);
      assert.equal(actual.selectedCourses[0].assignedSlotCount, 1);
      assert.equal(actual.selectedCourses[1].canRemove, true);
    }
  }
  const over = getDraftCourseRemovalPolicy(withSlots(input, [slot(input, courses[0]._id, { assignedCount: 31 })]));
  assertRowBlocked(over.selectedCourses[0], /no greater than maxCapacity/);
  assert.equal(over.selectedCourses[1].canRemove, true);
});

test('positive safe capacity boundaries allow decrementing full slots, including MAX_SAFE_INTEGER counts', () => {
  const input = context(undefined, { transactionsSupported: true });
  for (const [assignedCount, maxCapacity] of [[1, 1], [1, 30], [30, 30],
    [1, Number.MAX_SAFE_INTEGER], [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]]) {
    const actual = getDraftCourseRemovalPolicy(withSlots(input, [slot(input, input.courses[0]._id, { assignedCount, maxCapacity })]));
    assert.equal(actual.draft.canRemove, true);
    assert.equal(actual.selectedCourses[0].canRemove, true);
    assert.deepEqual(actual.selectedCourses[0].blockingReasons, []);
  }
});

test('assigned courses require transactions by default while slotless courses and base editing stay enabled', () => {
  const courses = [course('CSEN 301'), course('CSEN 302')];
  const input = context(courses);
  const assigned = withSlots(input, [slot(input, courses[0]._id)]);
  for (const transactionsSupported of [undefined, false, null, 'true']) {
    const actual = getDraftCourseRemovalPolicy({ ...assigned, transactionsSupported });
    assert.deepEqual(actual.draft, { canRemove: true, removalBlockingReasons: [] });
    assertRowBlocked(actual.selectedCourses[0], /replica-set MongoDB transaction/);
    assert.equal(actual.selectedCourses[1].canRemove, true);
    assert.deepEqual(actual.selectionIssues, []);
  }
  const enabled = getDraftCourseRemovalPolicy({ ...assigned, transactionsSupported: true });
  assert.ok(enabled.selectedCourses.every(({ canRemove }) => canRemove));
});

test('requires an existing Draft and a nonnegative safely incrementable revision, matching addition policy', () => {
  const input = context();
  for (const schedule of [null, undefined]) {
    assertBaseBlocked(getDraftCourseRemovalPolicy({ ...input, schedule }), /existing Draft/);
  }
  for (const status of ['Ready for Student Review', 'Processed', 'Pending Approval', '', undefined, null]) {
    assertBaseBlocked(getDraftCourseRemovalPolicy({ ...input, schedule: { ...input.schedule, status } }), /Draft|status/);
  }
  for (const __v of [undefined, null, '0', -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1]) {
    const candidate = { ...input, schedule: { ...input.schedule, __v } };
    assertBaseBlocked(getDraftCourseRemovalPolicy(candidate), /version/);
    assert.equal(getDraftCoursePolicy({
      ...candidate, student: { currentSemester: 3, gpa: 2 }, selectedCourseIds: [],
      eligibility: { courses: [], unavailableReasons: [] },
    }).draft.version, null);
  }
  for (const __v of [0, 7, Number.MAX_SAFE_INTEGER - 1]) {
    assert.equal(getDraftCourseRemovalPolicy({ ...input, schedule: { ...input.schedule, __v } }).draft.canRemove, true);
  }
});

test('advising deadlines are inclusive Cairo calendar days in winter and summer, not exact instants or UTC days', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-08T22:30:00Z') });
  const input = context();
  const check = (advisingDeadline) => getDraftCourseRemovalPolicy({ ...input, term: { ...input.term, advisingDeadline } });
  for (const deadline of [new Date('2026-11-09T00:00:00Z'), '2026-11-08T22:00:00Z']) {
    assert.equal(check(deadline).draft.canRemove, true);
  }
  assertBaseBlocked(check('2026-11-08T21:59:59Z'), /advising period is closed/);
  t.mock.timers.setTime(Date.parse('2026-11-09T21:59:59Z'));
  assert.equal(check('2026-11-09T00:00:00Z').draft.canRemove, true);
  t.mock.timers.setTime(Date.parse('2026-11-09T22:00:00Z'));
  assertBaseBlocked(check('2026-11-09T00:00:00Z'), /advising period is closed/);
  t.mock.timers.setTime(Date.parse('2026-07-08T21:30:00Z'));
  assert.equal(check('2026-07-08T21:00:00Z').draft.canRemove, true);
  assertBaseBlocked(check('2026-07-08T20:59:59Z'), /advising period is closed/);
  t.mock.timers.setTime(Date.parse('2026-07-09T21:00:00Z'));
  assertBaseBlocked(check('2026-07-08T21:00:00Z'), /advising period is closed/);
});

test('missing terms and malformed deadlines fail closed without throwing', () => {
  const input = context();
  for (const term of [null, undefined, {}, ...[undefined, null, '', 'invalid', new Date(NaN), 0, {}]
    .map((advisingDeadline) => ({ ...input.term, advisingDeadline }))]) {
    assertBaseBlocked(getDraftCourseRemovalPolicy({ ...input, term }), /deadline/);
  }
});

test('sorts stably by case-insensitive code then ID, with unresolved summaries last', () => {
  const courses = [
    course('csen 301', { _id: new Types.ObjectId('000000000000000000000002') }),
    course('CSEN 301', { _id: new Types.ObjectId('000000000000000000000001') }),
    course('CSEN 101'), course(null),
  ];
  const orphan = new Types.ObjectId();
  const input = context(courses);
  input.schedule.selectedCourseIds.push(orphan);
  const actual = getDraftCourseRemovalPolicy(input);
  const reordered = getDraftCourseRemovalPolicy({
    ...input, courses: [...courses].reverse(),
    schedule: { ...input.schedule, selectedCourseIds: [...input.schedule.selectedCourseIds].reverse() },
  });
  assert.deepEqual(actual.selectedCourses, reordered.selectedCourses);
  assert.deepEqual(actual.selectedCourses.slice(0, 3).map(({ id }) => id),
    [courses[2], courses[1], courses[0]].map(({ _id }) => String(_id)));
  assert.ok(actual.selectedCourses.slice(3).every(({ code }) => code === null));
});

test('does not mutate frozen inputs or share output reason arrays across rows, base or calls', () => {
  const input = context([course('CSEN 301'), course('CSEN 302')]);
  const assigned = withSlots(input, [slot(input, input.courses[0]._id)]);
  assigned.schedule.status = 'Processed';
  const before = JSON.stringify(assigned);
  const freeze = (value) => {
    if (!value || typeof value !== 'object' || value instanceof Types.ObjectId) return;
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  };
  freeze(assigned);
  const actual = getDraftCourseRemovalPolicy(assigned);
  assert.deepEqual(actual, getDraftCourseRemovalPolicy(assigned));
  actual.selectedCourses[0].blockingReasons.push('Changed row');
  actual.draft.removalBlockingReasons.push('Changed base');
  actual.selectionIssues.push('Changed issues');
  assert.equal(actual.selectedCourses[1].blockingReasons.includes('Changed row'), false);
  assert.equal(actual.selectedCourses[1].blockingReasons.includes('Changed base'), false);
  assert.equal(actual.selectedCourses[0].blockingReasons.includes('Changed base'), false);
  assert.equal(JSON.stringify(assigned), before);
  const repeated = getDraftCourseRemovalPolicy(assigned);
  assert.ok(!repeated.selectedCourses[0].blockingReasons.includes('Changed row'));
  assert.ok(!repeated.draft.removalBlockingReasons.includes('Changed base'));
  assert.deepEqual(repeated.selectionIssues, []);
});
