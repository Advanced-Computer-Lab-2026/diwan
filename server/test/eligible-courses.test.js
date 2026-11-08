import test from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { getEligibleCourses } from '../utils/eligible-courses.js';
import { bachelorCompanions } from '../utils/bachelor-project.js';

const course = (code = 'CSEN 301', overrides = {}) => ({
  _id: new Types.ObjectId(), code, name: code, creditHours: 4, type: 'core',
  studyPlan: [{ major: 'CS', semester: 3 }, { major: 'DMET', semester: 3 }],
  offeringSeasons: ['Winter'], prerequisites: [], ...overrides,
});
const record = (courseId, result, academicYear = '2025/2026', season = 'Winter') => ({
  courseId, result, academicYear, season,
});
const context = (courses, overrides = {}) => {
  const student = { major: 'CS', currentSemester: 3 };
  const term = { _id: new Types.ObjectId(), season: 'Winter', academicYear: '2025/2026' };
  return {
    student, term, courses, records: [],
    offerings: courses.map((entry) => ({
      _id: new Types.ObjectId(), courseId: entry._id, termId: term._id, isPublished: true,
      eligibleGroups: [{ major: student.major, semester: student.currentSemester }],
    })),
    ...overrides,
  };
};
const ids = (result) => result.courses.map(({ id }) => id);

test('returns exact flat DTOs with raw ObjectId references and selected flags', () => {
  const prerequisite = course('CSEN 102');
  const candidate = course('CSEN 301', { prerequisites: [prerequisite._id] });
  const other = course('CSEN 302');
  const input = context([candidate, other, prerequisite], {
    records: [record(prerequisite._id, 'passed')],
    selectedCourseIds: [new Types.ObjectId(String(candidate._id))],
  });
  assert.deepEqual(getEligibleCourses(input), {
    courses: [candidate, other].map((entry, index) => ({
      id: String(entry._id), offeringId: String(input.offerings[index]._id),
      code: entry.code, name: entry.name, creditHours: 4, type: 'core', plannedSemester: 3,
      offeringSeasons: ['Winter'],
      prerequisites: index === 0
        ? [{ id: String(prerequisite._id), code: prerequisite.code, name: prerequisite.name }] : [],
      selected: index === 0, requiresExtraHours: false,
    })),
    unavailableReasons: [],
  });
});

test('sorts codes case-insensitively and breaks ties by ID without merging course identities', () => {
  const first = course('csen 301', { _id: new Types.ObjectId('000000000000000000000001') });
  const second = course('CSEN 301', { _id: new Types.ObjectId('000000000000000000000002') });
  const last = course('DMET 502');
  const input = context([last, second, first], { selectedCourseIds: [second._id] });
  const actual = getEligibleCourses(input);
  assert.deepEqual(ids(actual), [first, second, last].map((entry) => String(entry._id)));
  assert.deepEqual(actual.courses.map(({ selected }) => selected), [false, true, false]);
  input.records = [record(first._id, 'passed')];
  assert.deepEqual(ids(getEligibleCourses(input)), [second, last].map((entry) => String(entry._id)));
});

test('requires a supported declared major and a positive integer recorded current semester', () => {
  const input = context([course()]);
  for (const major of [undefined, null, '', 'MET', 'cs']) {
    const actual = getEligibleCourses({ ...input, student: { ...input.student, major } });
    assert.deepEqual(actual.courses, []);
    assert.ok(actual.unavailableReasons.some((reason) => /major/i.test(reason)));
  }
  for (const currentSemester of [undefined, null, 0, -1, 3.5, '3', NaN, Infinity]) {
    const actual = getEligibleCourses({ ...input, student: { ...input.student, currentSemester } });
    assert.deepEqual(actual.courses, []);
    assert.ok(actual.unavailableReasons.some((reason) => /semester/i.test(reason)));
  }
  const actual = getEligibleCourses({ ...input, student: null });
  assert.deepEqual(actual.courses, []);
  assert.equal(actual.unavailableReasons.length, 2);
});

test('uses the major-specific plan, includes earlier semesters and validates plan boundaries', () => {
  const earlier = course('CSEN 102', { studyPlan: [{ major: 'CS', semester: 1 }] });
  const current = course('CSEN 301');
  const shared = course('DMET 502', {
    studyPlan: [{ major: 'DMET', semester: 3 }, { major: 'CS', semester: 7 }],
  });
  const invalid = [0, 4, 11, 2.5, '2', null].map((semester) =>
    course('CSEN 999', { studyPlan: [{ major: 'CS', semester }] }));
  const input = context([earlier, current, shared, ...invalid,
    course('DMET 301', { studyPlan: [{ major: 'DMET', semester: 1 }] }),
    course('CSEN 998', { studyPlan: [null] }),
  ]);
  assert.deepEqual(ids(getEligibleCourses(input)), [earlier, current].map((entry) => String(entry._id)));
  input.student.major = 'DMET';
  input.offerings.forEach((offering) => { offering.eligibleGroups = [{ major: 'DMET', semester: 3 }]; });
  const actual = getEligibleCourses(input);
  assert.ok(ids(actual).includes(String(shared._id)));
  assert.equal(actual.courses.find(({ id }) => id === String(shared._id)).plannedSemester, 3);

  const tenth = course('CSEN 1001', { studyPlan: [{ major: 'CS', semester: 10 }] });
  const boundary = context([tenth]);
  boundary.student.currentSemester = 10;
  boundary.offerings[0].eligibleGroups[0].semester = 10;
  assert.deepEqual(ids(getEligibleCourses(boundary)), [String(tenth._id)]);
});

test('requires major and exact current semester in the same eligibleGroups element', () => {
  const input = context([course(), course('CSEN 302'), course('CSEN 303'), course('CSEN 304')]);
  input.offerings[0].eligibleGroups = [{ major: 'CS', semester: 1 }];
  input.offerings[1].eligibleGroups = [{ major: 'CS', semester: 1 }, { major: 'DMET', semester: 3 }];
  input.offerings[2].eligibleGroups = [{ major: 'CS', semester: 4 }];
  input.offerings[3].eligibleGroups = [null, { major: 'DMET', semester: 1 }, { major: 'CS', semester: 3 }];
  assert.deepEqual(ids(getEligibleCourses(input)), [String(input.courses[3]._id)]);
});

test('does not project semester progression into future academic terms', () => {
  const future = course('CSEN 401', { studyPlan: [{ major: 'CS', semester: 4 }] });
  const input = context([course(), future]);
  input.term.academicYear = '2030/2031';
  input.term.termStart = new Date('2030-10-01');
  input.offerings[1].eligibleGroups = [{ major: 'CS', semester: 4 }];
  assert.deepEqual(ids(getEligibleCourses(input)), [String(input.courses[0]._id)]);
  input.offerings[1].eligibleGroups = [{ major: 'CS', semester: 3 }];
  assert.deepEqual(ids(getEligibleCourses(input)), [String(input.courses[0]._id)]);
});

test('requires catalogue season and an actual published offering in the selected term', () => {
  const input = context([
    course('CSEN 301'), course('CSEN 302'), course('CSEN 303'),
    course('CSEN 304', { offeringSeasons: ['Spring'] }), course('CSEN 305'),
  ]);
  input.offerings[0].isPublished = false;
  input.offerings[1].termId = new Types.ObjectId();
  input.offerings.pop();
  input.offerings.push({ ...input.offerings[2], _id: new Types.ObjectId(), courseId: new Types.ObjectId() });
  assert.deepEqual(ids(getEligibleCourses(input)), [String(input.courses[2]._id)]);
  const summer = context([course('CSEN 301', { offeringSeasons: ['Winter', 'Summer'] }), course('CSEN 302')]);
  summer.term.season = 'Summer';
  assert.deepEqual(ids(getEligibleCourses(summer)), [String(summer.courses[0]._id)]);
});

test('excludes latest passed and mandatory results, permits current and fails closed on unknown results', () => {
  const results = ['passed', 'failed', 'unattended', 'current', null, undefined, 'unknown'];
  const courses = results.map((result, index) => course(`CSEN 30${index}`));
  const unrecorded = course('CSEN 400');
  const input = context([...courses, unrecorded], {
    records: courses.map((entry, index) => record(entry._id, results[index])),
    selectedCourseIds: courses.map((entry) => entry._id),
  });
  assert.deepEqual(ids(getEligibleCourses(input)), [courses[3], unrecorded].map((entry) => String(entry._id)));
});

test('uses latest academic year and Makeup ordering for both candidates and prerequisites', () => {
  const prerequisite = course('CSEN 102');
  const candidate = course('CSEN 301', { prerequisites: [prerequisite._id] });
  const input = context([candidate, prerequisite], {
    records: [
      record(prerequisite._id, 'passed', '2025/2026', 'Makeup 2'),
      record(prerequisite._id, 'failed', '2025/2026', 'Makeup 1'),
      record(prerequisite._id, 'failed', '2025/2026', 'Summer'),
      record(prerequisite._id, 'current', '2025/2026', 'Spring'),
      record(prerequisite._id, 'failed'),
      record(candidate._id, 'failed', '2025/2026', 'Makeup 2'),
      record(candidate._id, 'current', '2026/2027', 'Winter'),
    ],
  });
  assert.deepEqual(ids(getEligibleCourses(input)), [String(candidate._id)]);
  input.records.push(record(prerequisite._id, 'current', '2026/2027', 'Winter'));
  assert.deepEqual(ids(getEligibleCourses(input)), [String(prerequisite._id)]);
  input.records.push(record(candidate._id, 'passed', '2026/2027', 'Spring'));
  assert.deepEqual(ids(getEligibleCourses(input)), [String(prerequisite._id)]);
});

test('every prerequisite must resolve and be latest-passed, never merely selected or current', () => {
  const first = course('CSEN 101');
  const second = course('CSEN 102');
  const candidate = course('CSEN 301', { prerequisites: [first._id, second._id] });
  const input = context([candidate, first, second], {
    selectedCourseIds: [first._id, second._id], records: [record(first._id, 'passed')],
  });
  assert.equal(ids(getEligibleCourses(input)).includes(String(candidate._id)), false);
  for (const result of [undefined, 'current', 'failed', 'unattended', null, 'unknown', 'passed']) {
    input.records = [record(first._id, 'passed'), record(second._id, result)];
    assert.equal(ids(getEligibleCourses(input)).includes(String(candidate._id)), result === 'passed');
  }
  for (const ref of [null, new Types.ObjectId()]) {
    candidate.prerequisites = [first._id, ref];
    input.records.push(record(ref, 'passed'));
    assert.equal(ids(getEligibleCourses(input)).includes(String(candidate._id)), false);
  }
});

test('empty catalogues, records and offerings are ordinary empty results', () => {
  assert.deepEqual(getEligibleCourses(context([])), { courses: [], unavailableReasons: [] });
  assert.deepEqual(getEligibleCourses(context([course()], { offerings: [] })), {
    courses: [], unavailableReasons: [],
  });
  const input = context([course()]);
  assert.equal(getEligibleCourses(input).courses.length, 1);
  for (const term of [null, { _id: input.term._id, season: 'Makeup 1' }]) {
    const actual = getEligibleCourses({ ...input, term });
    assert.deepEqual(actual.courses, []);
    assert.ok(actual.unavailableReasons.some((reason) => /term/i.test(reason)));
  }
});

test('skips malformed DTO data and unresolved offering courses instead of fabricating fields', () => {
  const malformed = [
    ...[undefined, null, -1, '4', NaN, Infinity].map((creditHours) => ({ creditHours })),
    { code: '' }, { code: null }, { name: ' ' }, { name: null }, { type: undefined }, { type: 'unknown' },
    { offeringSeasons: null }, { offeringSeasons: ['Winter', null] }, { prerequisites: null },
    { studyPlan: null }, { _id: null },
  ].map((overrides) => course('CSEN 999', overrides));
  const valid = course('CSEN 301', { creditHours: 0 });
  const input = context([valid, ...malformed]);
  input.courses.push(null, {});
  input.offerings.push(null, { ...input.offerings[0], courseId: null });
  input.records.push(null, record(null, 'passed'));
  assert.deepEqual(ids(getEligibleCourses(input)), [String(valid._id)]);
  input.offerings[0]._id = null;
  assert.deepEqual(getEligibleCourses(input), { courses: [], unavailableReasons: [] });
});

test('unresolved selections do not block normal reads but explain unavailability with a project', () => {
  const input = context([course()], { selectedCourseIds: [null, new Types.ObjectId()] });
  assert.equal(getEligibleCourses(input).courses.length, 1);
  assert.deepEqual(getEligibleCourses({ ...input, bachelorProjectSelected: true }), {
    courses: [], unavailableReasons: bachelorCompanions([null, null]).issues,
  });
});

test('project companions reuse category policy and are always extra hours without finance or capacity filtering', () => {
  const core = course('CSEN 301', { creditHours: 100 });
  const german = course('de 101', { type: 'huma' });
  const seminar = course('HUMA 999', { name: 'Seminar', type: 'huma' });
  const unsupported = course('AS 102', { type: 'huma' });
  const elective = course('CSEN 905', { type: 'elective' });
  const input = context([core, german, seminar, unsupported, elective], { bachelorProjectSelected: true });
  input.student = { ...input.student, gpa: 4, creditHourAllowance: 0, walletBalance: 0 };
  input.offerings.forEach((offering) => { offering.remainingCapacity = 0; });
  const actual = getEligibleCourses(input);
  assert.deepEqual(new Set(ids(actual)), new Set([core, german, seminar].map((entry) => String(entry._id))));
  assert.ok(actual.courses.every(({ requiresExtraHours }) => requiresExtraHours));
  assert.deepEqual(actual.unavailableReasons, []);
  assert.equal(getEligibleCourses({ ...input, bachelorProjectSelected: false }).courses.length, 5);
});

test('project candidate unions respect two-core, two-humanities and four-total caps after deduplication', () => {
  const cores = [course('CSEN 301'), course('CSEN 302'), course('CSEN 303')];
  const humanities = ['DE 101', 'DE 202', 'DE 303'].map((code) => course(code, { type: 'huma' }));
  const input = context([...cores, ...humanities], { bachelorProjectSelected: true });
  input.selectedCourseIds = [cores[0]._id, new Types.ObjectId(String(cores[0]._id)), cores[1]._id];
  let actual = getEligibleCourses(input);
  assert.equal(actual.courses.length, 5);
  assert.ok(!ids(actual).includes(String(cores[2]._id)));
  assert.ok(actual.courses.filter(({ selected }) => selected).length === 2);

  input.selectedCourseIds = [humanities[0]._id, humanities[1]._id];
  actual = getEligibleCourses(input);
  assert.equal(actual.courses.length, 5);
  assert.ok(!ids(actual).includes(String(humanities[2]._id)));

  const selected = [cores[0], cores[1], humanities[0], humanities[1]];
  input.selectedCourseIds = selected.map((entry) => entry._id);
  actual = getEligibleCourses(input);
  assert.deepEqual(new Set(ids(actual)), new Set(input.selectedCourseIds.map(String)));
  assert.ok(actual.courses.every(({ selected, requiresExtraHours }) => selected && requiresExtraHours));

  input.selectedCourseIds = [...input.selectedCourseIds, cores[2]._id];
  const expectedIssues = bachelorCompanions([...selected, cores[2]]).issues;
  assert.ok(expectedIssues.some((issue) => /four courses/.test(issue)));
  assert.deepEqual(getEligibleCourses(input), { courses: [], unavailableReasons: expectedIssues });
});

test('invalid existing project selections block the list with shared-policy explanations', () => {
  const valid = course();
  const unsupported = course('CSEN 905', { type: 'elective' });
  const invalidHours = course('CSEN 302', { creditHours: -1 });
  const input = context([valid, unsupported, invalidHours], { bachelorProjectSelected: true });
  for (const entry of [unsupported, invalidHours]) {
    input.selectedCourseIds = [entry._id];
    assert.deepEqual(getEligibleCourses(input), {
      courses: [], unavailableReasons: bachelorCompanions([entry]).issues,
    });
  }
});

test('reads do not mutate inputs and returned arrays do not alias catalogue arrays', () => {
  const prerequisite = course('CSEN 102');
  const candidate = course('CSEN 301', { prerequisites: [prerequisite._id] });
  const input = context([candidate, prerequisite], {
    records: [record(prerequisite._id, 'passed')], selectedCourseIds: [candidate._id],
    bachelorProjectSelected: true,
  });
  const before = JSON.stringify(input);
  const freeze = (value) => {
    if (!value || typeof value !== 'object' || value instanceof Types.ObjectId) return;
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  };
  freeze(input);
  const actual = getEligibleCourses(input);
  assert.deepEqual(actual, getEligibleCourses(input));
  assert.equal(actual.courses.length, 1);
  actual.courses[0].offeringSeasons.push('Summer');
  actual.courses[0].prerequisites[0].name = 'Changed';
  actual.courses[0].prerequisites.push({ id: 'other', code: 'OTHER 101', name: 'Other' });
  assert.equal(JSON.stringify(input), before);
});
