import test from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { bachelorEligibility, bachelorCompanions } from '../utils/bachelor-project.js';
import { latestCourseRecords, SEASON_ORDER } from '../utils/mandatory-courses.js';
import { courses as seedCourses } from '../seed/data/courses.js';

const course = (id, code = 'CSEN 301', overrides = {}) => ({
  _id: id, code, name: code, creditHours: 4, type: 'core',
  studyPlan: [{ major: 'CS', semester: 1 }, { major: 'DMET', semester: 1 }],
  ...overrides,
});
const record = (courseId, result = 'passed', academicYear = '2025/2026', season = 'Spring') => ({
  courseId, result, academicYear, season,
});
const summary = ({ _id, id, code, name }) => ({ id: _id ?? id, code, name });
const english = ['AS 102', 'SM 101', 'CPS 402', 'RPW 401'].map((code, index) =>
  course(`english-${index}`, code, { type: 'huma' }));
const curriculum = [
  course('first', 'CSEN 102'),
  course('second', 'CSEN 202'),
  course('third', 'CSEN 301'),
  ...english,
];
const passedRecords = (courses = curriculum) => courses.map(({ _id, id }) => record(_id ?? id));
const eligibility = (overrides = {}) => bachelorEligibility({
  major: 'CS', courses: curriculum, records: passedRecords(), ...overrides,
});

test('eligibility returns the exact contract and allows zero, one or two non-English failures', () => {
  for (let count = 0; count <= 3; count += 1) {
    const records = passedRecords().map((entry, index) =>
      index < count ? { ...entry, result: 'failed' } : entry);
    const result = eligibility({ records });
    assert.deepEqual(result, {
      eligible: count <= 2,
      reasons: count <= 2 ? [] : ['More than two semester 1-6 courses are failed.'],
      failedCourses: curriculum.slice(0, count).map(summary),
      incompleteCourses: [], englishIncomplete: [],
    });
  }
});

test('unattended, current, null, unknown and missing results block eligibility', () => {
  for (const result of ['unattended', 'current', null, undefined, 'unknown']) {
    const records = passedRecords().map((entry, index) => index === 0 ? { ...entry, result } : entry);
    const actual = eligibility({ records });
    assert.equal(actual.eligible, false);
    assert.deepEqual(actual.incompleteCourses, [summary(curriculum[0])]);
    assert.deepEqual(actual.failedCourses, []);
    assert.ok(actual.reasons.length > 0);
  }
  assert.deepEqual(eligibility({ records: passedRecords().slice(1) }).incompleteCourses,
    [summary(curriculum[0])]);
});

test('every English course must be passed, including when outside the selected study plan', () => {
  const courses = curriculum.map((entry) => english.includes(entry) ? { ...entry, studyPlan: [] } : entry);
  for (const englishCourse of english) {
    for (const result of ['failed', 'unattended', 'current', null, undefined]) {
      const records = passedRecords().map((entry) =>
        entry.courseId === englishCourse._id ? { ...entry, result } : entry);
      const actual = eligibility({ courses, records });
      assert.equal(actual.eligible, false);
      assert.deepEqual(actual.englishIncomplete, [summary(englishCourse)]);
      assert.deepEqual(actual.failedCourses, []);
      assert.deepEqual(actual.incompleteCourses, []);
      assert.ok(actual.reasons.some((reason) => /English/.test(reason)));
    }
    const records = passedRecords().filter((entry) => entry.courseId !== englishCourse._id);
    assert.deepEqual(eligibility({ courses, records }).englishIncomplete, [summary(englishCourse)]);
  }
  assert.equal(eligibility({ courses }).eligible, true);
});

test('eligibility fails closed without a declared supported major or catalogue evidence', () => {
  for (const major of [undefined, null, '', 'MET', 'cs']) {
    const actual = eligibility({ major });
    assert.equal(actual.eligible, false);
    assert.ok(actual.reasons.some((reason) => /major/.test(reason)));
  }
  for (const courses of [undefined, null, [], [null], [{}], ['unresolved']]) {
    const actual = eligibility({ courses });
    assert.equal(actual.eligible, false);
    assert.ok(actual.reasons.length > 0);
  }
  assert.equal(bachelorEligibility().eligible, false);
  for (const records of [null, [], {}]) {
    const actual = eligibility({ records });
    assert.equal(actual.eligible, false);
    assert.equal(actual.incompleteCourses.length, 3);
    assert.equal(actual.englishIncomplete.length, 4);
  }
  assert.equal(eligibility({
    major: undefined, courses: curriculum.map((entry) => ({ ...entry, studyPlan: [null] })),
  }).eligible, false);
});

test('all four actual spaced English codes must exist in the catalogue', () => {
  for (const englishCourse of english) {
    const courses = curriculum.filter((entry) => entry !== englishCourse);
    const records = passedRecords(courses);
    const actual = eligibility({ courses, records });
    assert.equal(actual.eligible, false);
    assert.ok(actual.reasons.some((reason) => reason.includes(englishCourse.code)));
  }
  const courses = curriculum.map((entry) => english.includes(entry)
    ? { ...entry, code: entry.code.replace(' ', '') } : entry);
  assert.equal(eligibility({ courses }).eligible, false);
});

test('course identity follows the catalogue case-insensitive code convention', () => {
  const courses = curriculum.map((entry) => ({ ...entry, code: entry.code.toLowerCase() }));
  assert.equal(eligibility({ courses }).eligible, true);
  const german = bachelorCompanions([course('german', 'De 101', { type: 'huma' })]);
  assert.equal(german.humanitiesCount, 1);
  assert.deepEqual(german.issues, []);
});

test('required courses follow the selected major and semester 1-6 boundaries', () => {
  const shared = course('shared', 'DMET 502', {
    studyPlan: [{ major: 'CS', semester: 7 }, { major: 'DMET', semester: 5 }],
  });
  const sixth = course('sixth', 'CSEN 601', { studyPlan: [{ major: 'CS', semester: 6 }] });
  const excluded = [0, 7, 8, 10].map((semester) => course(`semester-${semester}`, 'CSEN 901', {
    studyPlan: [{ major: 'CS', semester }],
  }));
  const courses = [...curriculum, shared, sixth, ...excluded];
  const csResult = eligibility({ courses });
  assert.deepEqual(csResult.incompleteCourses, [summary(sixth)]);
  const dmetResult = eligibility({ courses, major: 'DMET' });
  assert.deepEqual(dmetResult.incompleteCourses, [summary(shared)]);
  assert.equal(eligibility({ courses, records: [...passedRecords(), record('sixth')] }).eligible, true);

  const noCurriculum = curriculum.map((entry) => ({ ...entry, studyPlan: [{ major: 'DMET', semester: 7 }] }));
  const emptyPlan = eligibility({ courses: noCurriculum });
  assert.equal(emptyPlan.eligible, false);
  assert.ok(emptyPlan.reasons.some((reason) => /No semester 1-6 curriculum/.test(reason)));
});

test('actual seeded curricula support CS and DMET without requiring later-semester courses', () => {
  const courses = seedCourses.map((entry, index) => ({ ...entry, _id: `seed-${index}` }));
  for (const major of ['CS', 'DMET']) {
    const required = courses.filter((entry) =>
      entry.studyPlan.some((plan) => plan.major === major && plan.semester <= 6));
    const result = bachelorEligibility({ major, courses, records: passedRecords(required) });
    assert.equal(result.eligible, true);
    assert.deepEqual(result.reasons, []);
  }
});

test('latestCourseRecords orders academic years before all seasons and keeps one record per course', () => {
  const records = SEASON_ORDER.map((season) => record('first', season, '2025/2026', season));
  assert.deepEqual(latestCourseRecords([...records].reverse()), [records.at(-1)]);
  const nextYear = record('first', 'current', '2026/2027', 'Winter');
  const other = record('second');
  assert.deepEqual(latestCourseRecords([nextYear, ...records, other]), [nextYear, other]);
  assert.deepEqual(latestCourseRecords([]), []);
});

test('eligibility uses the latest attempt rather than any historical pass or failure', () => {
  for (const result of ['passed', 'failed', 'current', 'unattended', null]) {
    const records = [
      record('first', result, '2026/2027', 'Winter'),
      ...passedRecords(),
      record('first', 'failed', '2025/2026', 'Makeup 2'),
    ];
    const actual = eligibility({ records });
    assert.equal(actual.eligible, result === 'passed' || result === 'failed');
    assert.deepEqual(actual.failedCourses, result === 'failed' ? [summary(curriculum[0])] : []);
  }
  for (const season of SEASON_ORDER.slice(1)) {
    const records = [...passedRecords(), record(english[3]._id, 'failed', '2025/2026', season)];
    records[records.findIndex((entry) => entry.courseId === english[3]._id)].season = 'Winter';
    assert.equal(eligibility({ records }).eligible, false);
    records.push(record(english[3]._id, 'passed', '2026/2027', 'Winter'));
    assert.equal(eligibility({ records }).eligible, true);
  }
});

test('duplicate catalogue references and populated or alternate record refs do not double-count', () => {
  const courses = [...curriculum, { ...curriculum[0] }, ...english];
  const records = passedRecords().map((entry, index) => index % 2
    ? { ...entry, courseId: { _id: entry.courseId } }
    : { ...entry, courseId: undefined, course: { id: entry.courseId } });
  records.push(record('first', 'failed', '2026/2027', 'Winter'));
  records.push(record({ id: 'first' }, 'failed', '2026/2027', 'Winter'));
  const actual = eligibility({ courses, records });
  assert.equal(actual.eligible, true);
  assert.deepEqual(actual.failedCourses, [summary(curriculum[0])]);
  assert.equal(eligibility({ courses, records: [] }).englishIncomplete.length, 4);
});

test('unknown, orphaned and null record references fail closed even with otherwise complete evidence', () => {
  for (const orphan of [
    null, {}, record(null), record(undefined), record('unknown'),
    record({ _id: 'unknown', code: 'CSEN 102', name: 'Not catalogue evidence' }),
    record({ code: 'CSEN 102', name: 'No ID' }),
  ]) {
    const actual = eligibility({ records: [...passedRecords(), orphan] });
    assert.equal(actual.eligible, false);
    assert.ok(actual.reasons.some((reason) => /unknown or unresolved/.test(reason)));
  }
  const records = passedRecords().filter((entry) => entry.courseId !== 'first');
  records.push(record({ _id: 'orphan', code: curriculum[0].code, name: curriculum[0].name }));
  assert.deepEqual(eligibility({ records }).incompleteCourses, [summary(curriculum[0])]);
});

test('ObjectId, string and populated references resolve to the same catalogue course', () => {
  const id = new Types.ObjectId();
  const first = { ...curriculum[0], _id: id };
  const courses = [first, ...curriculum.slice(1)];
  const records = [...passedRecords(courses), record({ _id: id }, 'failed', '2026/2027', 'Winter')];
  const actual = eligibility({ courses, records });
  assert.equal(actual.eligible, true);
  assert.deepEqual(actual.failedCourses, [{ ...summary(first), id: String(id) }]);
  const companions = bachelorCompanions([first, { ...first, _id: String(id) }]);
  assert.equal(companions.totalCount, 1);
  assert.equal(companions.courses[0].id, String(id));
});

test('companions return the exact empty contract without inventing bachelor hours or finance state', () => {
  assert.deepEqual(bachelorCompanions(), {
    courses: [], coreCount: 0, humanitiesCount: 0, totalCount: 0,
    creditHours: 0, requiresExtraHours: false, issues: [],
  });
});

test('all allowed humanities use actual spaced codes and take precedence over core type', () => {
  for (const code of ['DE 101', 'DE 202', 'DE 303', 'DE 404', 'MNGT 601', 'HUMA 1001']) {
    const entry = course('humanity', code);
    assert.deepEqual(bachelorCompanions([entry]), {
      courses: [{ ...summary(entry), creditHours: 4, category: 'humanities' }],
      coreCount: 0, humanitiesCount: 1, totalCount: 1, creditHours: 4,
      requiresExtraHours: true, issues: [],
    });
  }
});

test('only the exact case-insensitive Seminar name is a humanities companion', () => {
  for (const name of ['Seminar', 'seminar', 'SEMINAR', 'sEmInAr']) {
    const entry = course('seminar', undefined, { name, type: 'core' });
    const actual = bachelorCompanions([entry]);
    assert.equal(actual.courses[0].category, 'humanities');
    assert.equal(actual.coreCount, 0);
    assert.deepEqual(actual.issues, []);
  }
  for (const name of ['Research Seminar', 'Seminars', 'Seminar II', ' Seminar', 'Seminar ', 'Seminar\n']) {
    const actual = bachelorCompanions([course('not-seminar', 'HUMA 999', { name, type: 'huma' })]);
    assert.equal(actual.courses[0].category, 'unsupported');
    assert.equal(actual.humanitiesCount, 0);
  }
});

test('English, other humanities, electives and unspaced lookalikes are unsupported companions', () => {
  for (const code of [
    ...english.map((entry) => entry.code), 'HUMA 999', 'DE 102', 'DE 405',
    'DE101', 'DE202', 'DE303', 'DE404', 'MNGT601', 'HUMA1001',
  ]) {
    const actual = bachelorCompanions([course(code, code, { type: 'huma' })]);
    assert.equal(actual.courses[0].category, 'unsupported');
    assert.equal(actual.humanitiesCount, 0);
    assert.equal(actual.requiresExtraHours, true);
    assert.equal(actual.issues.length, 1);
  }
  for (const type of ['elective', undefined, 'unknown']) {
    assert.equal(bachelorCompanions([course('other', 'CSEN 905', { type })]).courses[0].category, 'unsupported');
  }
});

test('companions deduplicate by ID and charge every unique core or humanities companion', () => {
  const core = course('core');
  const humanity = course('humanity', 'DE 101', { creditHours: 2, type: 'huma' });
  const { _id, ...otherCore } = core;
  const actual = bachelorCompanions([core, { ...otherCore, id: _id }, humanity, { ...humanity }]);
  assert.deepEqual(actual, {
    courses: [
      { ...summary(core), creditHours: 4, category: 'core' },
      { ...summary(humanity), creditHours: 2, category: 'humanities' },
    ],
    coreCount: 1, humanitiesCount: 1, totalCount: 2, creditHours: 6,
    requiresExtraHours: true, issues: [],
  });
  const zeroHours = bachelorCompanions([course('zero', 'CSEN 301', { creditHours: 0, paid: true, approved: true })]);
  assert.equal(zeroHours.requiresExtraHours, true);
  assert.equal(zeroHours.creditHours, 0);
  assert.deepEqual(zeroHours.issues, []);
});

test('core, humanities and total companion caps apply after deduplication', () => {
  for (let coreCount = 0; coreCount <= 3; coreCount += 1) {
    for (let humanitiesCount = 0; humanitiesCount <= 3; humanitiesCount += 1) {
      const courses = [
        ...Array.from({ length: coreCount }, (_, index) => course(`core-${index}`)),
        ...Array.from({ length: humanitiesCount }, (_, index) => course(`humanity-${index}`, 'DE 101')),
      ];
      const actual = bachelorCompanions([...courses, ...courses]);
      assert.equal(actual.coreCount, coreCount);
      assert.equal(actual.humanitiesCount, humanitiesCount);
      assert.equal(actual.totalCount, coreCount + humanitiesCount);
      assert.equal(actual.creditHours, (coreCount + humanitiesCount) * 4);
      assert.equal(actual.issues.some((issue) => /two core/.test(issue)), coreCount > 2);
      assert.equal(actual.issues.some((issue) => /two humanities/.test(issue)), humanitiesCount > 2);
      assert.equal(actual.issues.some((issue) => /four courses/.test(issue)), coreCount + humanitiesCount > 4);
      assert.equal(actual.issues.length === 0, coreCount <= 2 && humanitiesCount <= 2);
    }
  }
  const unsupported = bachelorCompanions(Array.from({ length: 5 }, (_, index) =>
    course(`elective-${index}`, 'CSEN 905', { type: 'elective' })));
  assert.equal(unsupported.totalCount, 5);
  assert.ok(unsupported.issues.some((issue) => /four courses/.test(issue)));
});

test('null, unresolved and malformed companions produce issues instead of disappearing silently', () => {
  for (const entry of [
    null, undefined, 'unresolved-id', {}, { _id: 'unresolved-id' },
    { code: 'CSEN 301', name: 'No ID' }, course('missing-name', 'CSEN 301', { name: '' }),
    course('missing-code', '', { name: 'Seminar' }),
  ]) {
    const actual = bachelorCompanions([entry, curriculum[0]]);
    assert.equal(actual.issues.length, 1);
    assert.equal(actual.totalCount, 1);
    assert.equal(actual.requiresExtraHours, true);
  }
  for (const entries of [null, {}, 'unresolved']) assert.ok(bachelorCompanions(entries).issues.length > 0);
});

test('missing, negative, nonnumeric and nonfinite companion hours are not invented or summed', () => {
  for (const creditHours of [undefined, null, -1, '4', NaN, Infinity]) {
    const actual = bachelorCompanions([course('invalid', 'CSEN 301', { creditHours })]);
    assert.equal(actual.courses[0].creditHours, null);
    assert.equal(actual.creditHours, 0);
    assert.equal(actual.requiresExtraHours, true);
    assert.ok(actual.issues.some((issue) => /invalid credit hours/.test(issue)));
  }
});

test('helpers do not mutate their catalogue, records or companions', () => {
  const courses = structuredClone(curriculum);
  const records = passedRecords();
  const before = structuredClone({ courses, records });
  bachelorEligibility({ major: 'CS', courses, records });
  bachelorCompanions(courses);
  assert.deepEqual({ courses, records }, before);
});
