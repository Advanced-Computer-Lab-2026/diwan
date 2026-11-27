import test from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { getDraftCoursePolicy } from '../utils/draft-course-policy.js';
import { getEligibleCourses } from '../utils/eligible-courses.js';

const course = (code = 'CSEN 301', overrides = {}) => ({
  _id: new Types.ObjectId(), code, name: code, creditHours: 4, type: 'core',
  studyPlan: [{ major: 'CS', semester: 3 }], offeringSeasons: ['Winter'], prerequisites: [],
  ...overrides,
});
const record = (courseId, result, academicYear = '2025/2026', season = 'Winter') => ({
  courseId, result, academicYear, season,
});
const context = (courses = [course()], overrides = {}) => {
  const input = {
    student: { major: 'CS', currentSemester: 3, gpa: 2 },
    term: { _id: new Types.ObjectId(), season: 'Winter', advisingDeadline: new Date('2099-12-31T00:00:00Z') },
    schedule: { status: 'Draft', __v: 0, bachelorProject: null },
    courses, records: [], courseIds: [], ...overrides,
  };
  return {
    ...input,
    eligibility: overrides.eligibility ?? getEligibleCourses({
      ...input,
      offerings: courses.map((entry) => ({
        _id: new Types.ObjectId(), courseId: entry._id, termId: input.term?._id, isPublished: true,
        eligibleGroups: [{ major: input.student?.major, semester: input.student?.currentSemester }],
      })),
      bachelorProjectSelected: Boolean(input.schedule?.bachelorProject),
    }),
  };
};
const assertBlocked = (actual, pattern) => {
  assert.equal(actual.draft.canAdd, false);
  assert.equal(actual.draft.activatedExtraCreditHours, null);
  assert.equal(actual.draft.extraHoursUnavailableReason, 'Extra-hours activation is not integrated.');
  assert.ok(actual.draft.blockingReasons.some((reason) => pattern.test(reason)));
  for (const candidate of actual.courses) {
    assert.equal(candidate.canAdd, false);
    assert.ok(actual.draft.blockingReasons.every((reason) => candidate.blockingReasons.includes(reason)));
    assert.equal(new Set(candidate.blockingReasons).size, candidate.blockingReasons.length);
  }
};

test('approved mandatory removals unblock other courses without discarding academic history', () => {
  const failed = course('CSEN 102');
  const eligible = course('MATH 501');
  const input = context([failed, eligible], { records: [record(failed._id, 'failed')] });
  assertBlocked(getDraftCoursePolicy(input), /mandatory courses/);
  const allowed = getDraftCoursePolicy({ ...input, removedCourseIds: [String(failed._id)] });
  assert.equal(allowed.draft.canAdd, true);
  assert.equal(allowed.courses.find(({ id }) => id === String(eligible._id)).canAdd, true);
  assert.equal(input.records[0].result, 'failed');
  assertBlocked(getDraftCoursePolicy({ ...input, removedCourseIds: [String(eligible._id)] }), /mandatory courses/);
});

test('returns the exact draft DTO and preserves every eligibility field and list entry', () => {
  const input = context();
  const actual = getDraftCoursePolicy(input);
  assert.deepEqual(actual, {
    draft: {
      status: 'Draft', version: 0, canAdd: true, blockingReasons: [],
      selectedCreditHours: 0, allowedCreditHours: 34, remainingCreditHours: 34,
      extraCreditHoursRequired: 0, activatedExtraCreditHours: null,
      extraHoursUnavailableReason: 'Extra-hours activation is not integrated.',
    },
    courses: input.eligibility.courses.map((candidate) => ({ ...candidate, canAdd: true, blockingReasons: [] })),
  });
});

test('all standard allowances and probation rounding use the GPA boundary, not stored entitlements', () => {
  for (const [currentSemester, standard, probation] of [[3, 34, 26], [4, 34, 26],
    [5, 30, 23], [6, 30, 23], [7, 28, 21], [8, 24, 18], [10, 24, 18], [12, 24, 18]]) {
    for (const [gpa, expected] of [[0.7, standard], [3.699999, standard], [3.7, probation], [5, probation]]) {
      const input = context([], {
        student: { major: 'CS', currentSemester, gpa, academicStanding: 'Good', creditHourAllowance: 100 },
      });
      const actual = getDraftCoursePolicy(input);
      assert.equal(actual.draft.allowedCreditHours, expected, `semester ${currentSemester}, GPA ${gpa}`);
      assert.equal(actual.draft.remainingCreditHours, expected);
      assert.equal(actual.draft.extraCreditHoursRequired, 0);
      assert.equal(actual.draft.activatedExtraCreditHours, null);
      assert.equal(actual.draft.canAdd, true);
    }
  }
});

test('missing, nonnumeric, nonfinite and out-of-range GPAs fail closed without a zero allowance', () => {
  const input = context();
  for (const gpa of [undefined, null, '', '2', NaN, Infinity, -Infinity, 0, 0.699, 5.001]) {
    const actual = getDraftCoursePolicy({ ...input, student: { ...input.student, gpa } });
    assertBlocked(actual, /GPA/);
    assert.equal(actual.draft.allowedCreditHours, null);
    assert.equal(actual.draft.remainingCreditHours, null);
    assert.equal(actual.draft.extraCreditHoursRequired, null);
    assert.equal(actual.courses.length, input.eligibility.courses.length);
  }
});

test('semesters 1-2 have no specified allowance and invalid semesters cannot grant hours', () => {
  const input = context();
  for (const currentSemester of [1, 2, undefined, null, '3', 0, -1, 3.5, NaN, Infinity]) {
    const actual = getDraftCoursePolicy({ ...input, student: { ...input.student, currentSemester } });
    assertBlocked(actual, /semester/i);
    assert.equal(actual.draft.allowedCreditHours, null);
    assert.equal(actual.draft.remainingCreditHours, null);
    assert.equal(actual.draft.extraCreditHoursRequired, null);
    assert.equal(actual.draft.selectedCreditHours, 0);
  }
});

test('requires an existing Draft and normalizes unknown stored statuses', () => {
  const input = context();
  for (const schedule of [null, undefined]) {
    const actual = getDraftCoursePolicy({ ...input, schedule });
    assertBlocked(actual, /Create the draft/);
    assert.equal(actual.draft.status, null);
    assert.equal(actual.draft.version, null);
  }
  for (const status of ['Ready for Student Review', 'Processed', 'Pending Approval', '', null, undefined]) {
    const actual = getDraftCoursePolicy({ ...input, schedule: { status, __v: 2 } });
    assertBlocked(actual, /Draft|status/);
    assert.equal(actual.draft.status, ['Ready for Student Review', 'Processed'].includes(status) ? status : null);
    assert.equal(actual.draft.version, 2);
  }
});

test('invalid stored versions normalize to null and block additions rather than assuming version zero', () => {
  const input = context();
  for (const __v of [undefined, null, '0', -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1]) {
    const actual = getDraftCoursePolicy({ ...input, schedule: { ...input.schedule, __v } });
    assertBlocked(actual, /version/);
    assert.equal(actual.draft.version, null);
  }
  const actual = getDraftCoursePolicy({ ...input, schedule: { ...input.schedule, __v: 7 } });
  assert.equal(actual.draft.version, 7);
  assert.equal(actual.draft.canAdd, true);
});

test('advising deadlines are inclusive Cairo calendar days, not UTC days or exact instants', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-08T22:30:00Z') });
  const input = context();
  for (const advisingDeadline of [new Date('2026-11-09T00:00:00Z'), '2026-11-08T22:00:00Z']) {
    const actual = getDraftCoursePolicy({ ...input, term: { ...input.term, advisingDeadline } });
    assert.equal(actual.draft.canAdd, true);
  }
  const actual = getDraftCoursePolicy({
    ...input, term: { ...input.term, advisingDeadline: new Date('2026-11-08T21:59:59Z') },
  });
  assertBlocked(actual, /advising period is closed/);
  t.mock.timers.setTime(Date.parse('2026-11-09T21:59:59Z'));
  const sameDay = { ...input, term: { ...input.term, advisingDeadline: '2026-11-09T00:00:00Z' } };
  assert.equal(getDraftCoursePolicy(sameDay).draft.canAdd, true);
  t.mock.timers.setTime(Date.parse('2026-11-09T22:00:00Z'));
  assertBlocked(getDraftCoursePolicy(sameDay), /advising period is closed/);
});

test('missing terms and missing or malformed advising deadlines fail closed without throwing', () => {
  const input = context();
  for (const term of [null, undefined, {}, ...[null, '', 'invalid', new Date(NaN)].map((advisingDeadline) =>
    ({ ...input.term, advisingDeadline }))]) {
    assertBlocked(getDraftCoursePolicy({ ...input, term }), /deadline/);
  }
});

test('latest failed and unattended courses must be in the effective union, even when unoffered', () => {
  const failed = course('CSEN 101', { offeringSeasons: ['Spring'] });
  const unattended = course('CSEN 102');
  const recovered = course('CSEN 103');
  const input = context([failed, unattended, recovered, course()], {
    records: [
      record(failed._id, 'passed', '2025/2026', 'Summer'),
      record(failed._id, 'failed', '2025/2026', 'Makeup 2'),
      record(unattended._id, 'unattended'),
      record(recovered._id, 'failed'),
      record(recovered._id, 'passed', '2026/2027', 'Winter'),
    ],
    schedule: { status: 'Draft', __v: 0, approvedMandatoryRemovals: [failed._id, unattended._id] },
  });
  for (const courseIds of [[], [failed._id], [unattended._id]]) {
    assertBlocked(getDraftCoursePolicy({ ...input, courseIds }), /mandatory.*selected/);
  }
  const actual = getDraftCoursePolicy({ ...input, courseIds: [failed._id, unattended._id] });
  assert.equal(actual.draft.canAdd, true);
  assert.equal(actual.draft.selectedCreditHours, 8);
  assert.equal(actual.courses.length, 1);
});

test('unknown mandatory references block even when selected, null, empty or absent', () => {
  const input = context();
  for (const courseId of [new Types.ObjectId(), null, undefined, '', ' ', {}]) {
    for (const result of ['failed', 'unattended']) {
      const actual = getDraftCoursePolicy({
        ...input, records: [record(courseId, result)], courseIds: [courseId],
      });
      assertBlocked(actual, /Mandatory courses.*unknown or unresolved/);
    }
  }
  const missingReference = record(undefined, 'failed');
  delete missingReference.courseId;
  assertBlocked(getDraftCoursePolicy({ ...input, records: [missingReference] }), /Mandatory courses.*unknown/);
});

test('deduplicates raw ObjectIds across explicit, mandatory and slot-only selections by course identity', () => {
  const mandatory = course('CSEN 101', { creditHours: 5 });
  const slotOnly = course('CSEN 302', { creditHours: 3 });
  const input = context([mandatory, slotOnly, course()], {
    records: [record(mandatory._id, 'failed')],
    schedule: { status: 'Draft', __v: 0, courseIds: [mandatory._id], slotIds: [new Types.ObjectId()] },
    courseIds: [mandatory._id, new Types.ObjectId(String(mandatory._id)),
      slotOnly._id, new Types.ObjectId(String(slotOnly._id))],
  });
  const actual = getDraftCoursePolicy(input);
  assert.equal(actual.draft.selectedCreditHours, 8);
  assert.equal(actual.draft.remainingCreditHours, 26);
  assert.equal(actual.draft.extraCreditHoursRequired, 0);
  assert.equal(actual.draft.canAdd, true);
  const selected = actual.courses.find(({ id }) => id === String(slotOnly._id));
  assert.equal(selected.selected, true);
  assert.equal(selected.canAdd, false);
  assert.match(selected.blockingReasons.join(' '), /already selected/);
  const flagOnly = getDraftCoursePolicy({ ...input, courseIds: [mandatory._id] });
  assert.equal(flagOnly.courses.find(({ id }) => id === String(slotOnly._id)).canAdd, false);
});

test('unresolved selections and invalid selected credit hours produce null totals, never zero fallbacks', () => {
  const input = context();
  const known = input.courses[0];
  for (const ref of [null, undefined, '', new Types.ObjectId()]) {
    const actual = getDraftCoursePolicy({ ...input, courseIds: [known._id, ref, known._id] });
    assertBlocked(actual, /Selected courses.*unknown or unresolved/);
    assert.equal(actual.draft.selectedCreditHours, null);
    assert.equal(actual.draft.remainingCreditHours, null);
    assert.equal(actual.draft.extraCreditHoursRequired, null);
  }
  for (const creditHours of [undefined, null, '4', -1, NaN, Infinity]) {
    const invalid = course('CSEN 302', { creditHours });
    const actual = getDraftCoursePolicy({
      ...input, courses: [known, invalid], courseIds: [known._id, invalid._id, known._id],
    });
    assertBlocked(actual, /Selected courses.*invalid credit hours/);
    assert.equal(actual.draft.selectedCreditHours, null);
    assert.equal(actual.draft.remainingCreditHours, null);
    assert.equal(actual.draft.extraCreditHoursRequired, null);
  }
  const huge = [course('CSEN 302', { creditHours: 1e308 }), course('CSEN 303', { creditHours: 1e308 })];
  const overflow = getDraftCoursePolicy({ ...input, courses: huge, courseIds: huge.map(({ _id }) => _id) });
  assertBlocked(overflow, /invalid credit hours/);
  assert.equal(overflow.draft.selectedCreditHours, null);
  assert.equal(overflow.draft.extraCreditHoursRequired, null);
});

test('mandatory selections at or above the allowance globally block even zero-hour new courses', () => {
  for (const creditHours of [34, 35]) {
    const mandatory = course('CSEN 101', { creditHours });
    const input = context([mandatory, course('CSEN 302', { creditHours: 0 })], {
      records: [record(mandatory._id, 'failed')], courseIds: [mandatory._id],
    });
    const actual = getDraftCoursePolicy(input);
    assertBlocked(actual, /consume all allowed credit hours/);
    assert.equal(actual.draft.selectedCreditHours, creditHours);
    assert.equal(actual.draft.remainingCreditHours, 0);
    assert.equal(actual.draft.extraCreditHoursRequired, Math.max(0, creditHours - 34));
    assert.equal(actual.courses.length, 1);
  }
});

test('candidate limits allow an exact fit and distinguish global usability from whether any candidate fits', () => {
  const selected = course('CSEN 300', { creditHours: 30 });
  const input = context([selected, course('CSEN 301'), course('CSEN 302', { creditHours: 5 }),
    course('CSEN 303', { creditHours: 0 })], { courseIds: [selected._id] });
  const actual = getDraftCoursePolicy(input);
  assert.equal(actual.draft.canAdd, true);
  assert.equal(actual.draft.remainingCreditHours, 4);
  assert.deepEqual(actual.courses.map(({ canAdd }) => canAdd), [false, true, false, true]);
  assert.match(actual.courses[2].blockingReasons.join(' '), /exceed.*credit hours/);
  assert.match(actual.courses[0].blockingReasons.join(' '), /already selected/);
  for (const creditHours of [undefined, null, '4', -1, NaN, Infinity]) {
    const candidate = { ...input.eligibility.courses[1], creditHours };
    const invalid = getDraftCoursePolicy({ ...input, eligibility: { courses: [candidate], unavailableReasons: [] } });
    assert.equal(invalid.draft.canAdd, true);
    assert.equal(invalid.courses[0].canAdd, false);
    assert.match(invalid.courses[0].blockingReasons.join(' '), /invalid credit hours/);
  }
  const noFit = getDraftCoursePolicy({
    ...input, eligibility: { courses: [input.eligibility.courses[2]], unavailableReasons: [] },
  });
  assert.equal(noFit.draft.canAdd, true);
  assert.equal(noFit.courses[0].canAdd, false);
});

test('eligibility unavailability blocks additions without hiding courses and deduplicates shared reasons', () => {
  const input = context();
  const reason = 'A declared CS or DMET major is required.';
  const actual = getDraftCoursePolicy({
    ...input, student: { ...input.student, major: null },
    eligibility: { courses: input.eligibility.courses, unavailableReasons: [reason, reason] },
  });
  assertBlocked(actual, /major/);
  assert.deepEqual(actual.draft.blockingReasons, [reason]);
  assert.equal(actual.courses.length, 1);
  assert.deepEqual(actual.courses[0].blockingReasons, [reason]);
});

test('a selected project always blocks activation while the existing eligibility helper owns companion categories', () => {
  const candidates = [course(), course('DE 101', { type: 'huma' }), course('CSEN 905', { type: 'elective' })];
  const schedule = {
    status: 'Draft', __v: 0, bachelorProject: { selectedBy: new Types.ObjectId(), selectedAt: new Date() },
    extraHoursApproved: true, extraHoursPaid: true,
  };
  for (const courseIds of [[], [candidates[0]._id]]) {
    const input = context(candidates, {
      schedule, courseIds,
      student: { major: 'CS', currentSemester: 3, gpa: 2, walletBalance: 1e6 },
    });
    const actual = getDraftCoursePolicy(input);
    assertBlocked(actual, /extra hours.*financial settlement/i);
    assert.ok(actual.draft.remainingCreditHours > 0);
    assert.equal(actual.draft.extraCreditHoursRequired, courseIds.length === 0 ? 0 : 4);
    assert.deepEqual(actual.courses.map(({ id }) => id), candidates.slice(0, 2).map(({ _id }) => String(_id)));
    assert.ok(actual.courses.every(({ requiresExtraHours }) => requiresExtraHours));
    assert.equal(actual.courses.length, input.eligibility.courses.length);
  }
});

test('normal overage uses the effective standard allowance without granting extra-hour authority', () => {
  for (const [currentSemester, gpa, allowedCreditHours, expected] of [[5, 2, 30, 2], [3, 3.7, 26, 6]]) {
    const selected = course('CSEN 300', { creditHours: 32 });
    const input = context([selected, course()], {
      courseIds: [selected._id, new Types.ObjectId(String(selected._id))],
      student: { major: 'CS', currentSemester, gpa, walletBalance: 1e6, activatedExtraCreditHours: 100 },
      schedule: { status: 'Draft', __v: 0, extraHoursApproved: true, extraHoursPaid: true, activatedExtraCreditHours: 100 },
    });
    const actual = getDraftCoursePolicy(input);
    assertBlocked(actual, /consume all allowed credit hours/);
    assert.equal(actual.draft.selectedCreditHours, 32);
    assert.equal(actual.draft.allowedCreditHours, allowedCreditHours);
    assert.equal(actual.draft.remainingCreditHours, 0);
    assert.equal(actual.draft.extraCreditHoursRequired, expected);
  }
});

test('bachelor requirements count all unique companion hours even with unknown GPA, but never invent project hours', () => {
  const companions = [course('CSEN 301', { creditHours: 4 }), course('DE 101', { type: 'huma', creditHours: 3 })];
  for (const gpa of [2, 3.7, null]) {
    for (const courseIds of [[], [companions[0]._id, new Types.ObjectId(String(companions[0]._id)), companions[1]._id]]) {
      const input = context(companions, {
        courseIds,
        student: { major: 'CS', currentSemester: 3, gpa },
        schedule: { status: 'Draft', __v: 0, bachelorProject: { selectedBy: new Types.ObjectId(), selectedAt: new Date() } },
      });
      const actual = getDraftCoursePolicy(input);
      const expected = courseIds.length === 0 ? 0 : 7;
      assertBlocked(actual, /extra hours.*financial settlement/i);
      assert.equal(actual.draft.selectedCreditHours, expected);
      assert.equal(actual.draft.extraCreditHoursRequired, expected);
      assert.equal(actual.draft.allowedCreditHours, gpa === null ? null : gpa >= 3.7 ? 26 : 34);
      assert.equal(actual.draft.remainingCreditHours, gpa === null ? null : actual.draft.allowedCreditHours - expected);
    }
  }
  const input = context(companions, {
    courseIds: [companions[0]._id, new Types.ObjectId()],
    schedule: { status: 'Draft', __v: 0, bachelorProject: {} },
  });
  const actual = getDraftCoursePolicy(input);
  assertBlocked(actual, /Selected courses.*unknown or unresolved/);
  assert.equal(actual.draft.extraCreditHoursRequired, null);
});

test('does not mutate frozen inputs or share mutable annotation reason arrays', () => {
  const selected = course('CSEN 300');
  const input = context([selected, course()], { courseIds: [selected._id] });
  const before = JSON.stringify(input);
  const freeze = (value) => {
    if (!value || typeof value !== 'object' || value instanceof Types.ObjectId) return;
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  };
  freeze(input);
  const actual = getDraftCoursePolicy(input);
  assert.deepEqual(actual, getDraftCoursePolicy(input));
  actual.courses[0].canAdd = true;
  actual.courses[0].blockingReasons.push('Changed');
  actual.draft.blockingReasons.push('Changed globally');
  assert.deepEqual(actual.courses[1].blockingReasons, []);
  assert.equal(JSON.stringify(input), before);
  assert.deepEqual(getDraftCoursePolicy(input).draft.blockingReasons, []);
});
