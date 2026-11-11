import test from 'node:test';
import assert from 'node:assert/strict';
import { getAllowance, getAllowanceIssues, getExtraHoursRequirement, getStandardAllowance } from './credit-hours.js';

test('standard allowance follows every semester band and remains known after semester eight', () => {
  for (const [semester, expected] of [[3, 34], [4, 34], [5, 30], [6, 30], [7, 28],
    [8, 24], [9, 24], [10, 24], [12, 24]]) {
    assert.equal(getStandardAllowance(semester), expected);
  }
});

test('standard allowance rejects unspecified semesters and invalid numbers without coercion', () => {
  for (const semester of [1, 2, undefined, null, '', '3', 0, -1, 3.5, NaN, Infinity, -Infinity,
    true, false, [], {}, new Number(3)]) {
    assert.equal(getStandardAllowance(semester), null);
  }
});

test('allowance is a number with probation rounding at GPA 3.70 across every band', () => {
  for (const [currentSemester, standard, probation] of [[3, 34, 26], [4, 34, 26], [5, 30, 23],
    [6, 30, 23], [7, 28, 21], [8, 24, 18], [12, 24, 18]]) {
    for (const [gpa, expected] of [[0.7, standard], [3.699999, standard], [3.7, probation], [5, probation]]) {
      const student = { currentSemester, gpa, academicStanding: 'Good', creditHourAllowance: 100 };
      assert.equal(getAllowance(student), expected);
      assert.deepEqual(getAllowanceIssues(student), []);
    }
  }
});

test('allowance preserves the exact semester issues and returns null rather than zero', () => {
  for (const currentSemester of [1, 2, undefined, null, '', '3', 0, -1, 3.5, NaN, Infinity, -Infinity,
    true, false, [], {}, new Number(3)]) {
    const student = { currentSemester, gpa: 2 };
    assert.equal(getAllowance(student), null);
    assert.deepEqual(getAllowanceIssues(student), [currentSemester === 1 || currentSemester === 2
      ? 'The credit-hour allowance for semesters 1-2 is not specified.'
      : 'A positive integer current semester is required.']);
  }
});

test('allowance rejects missing, nonnumeric, nonfinite and out-of-range GPA with the existing issue', () => {
  for (const gpa of [undefined, null, '', '2', NaN, Infinity, -Infinity, 0, 0.699, 5.001,
    true, false, [], {}, new Number(2)]) {
    const student = { currentSemester: 3, gpa };
    assert.equal(getAllowance(student), null);
    assert.deepEqual(getAllowanceIssues(student), [
      'A finite GPA between 0.7 and 5 is required to determine the credit-hour allowance.',
    ]);
  }
});

test('missing student data reports semester then GPA issues without granting an allowance', () => {
  for (const student of [undefined, null, {}]) {
    assert.equal(getAllowance(student), null);
    assert.deepEqual(getAllowanceIssues(student), [
      'A positive integer current semester is required.',
      'A finite GPA between 0.7 and 5 is required to determine the credit-hour allowance.',
    ]);
  }
});

test('normal required extra hours are the nonnegative overage, including known zero and fractional hours', () => {
  for (const [selectedCreditHours, allowedCreditHours, expected] of [
    [0, 24, 0], [20, 24, 0], [24, 24, 0], [28, 24, 4], [30, 26, 4], [24.5, 24, 0.5],
    [0, 0, 0], [3, 0, 3],
  ]) {
    assert.equal(getExtraHoursRequirement({ selectedCreditHours, allowedCreditHours, bachelorProjectSelected: false }), expected);
  }
});

test('required hours remain unknown for invalid selected totals or an unknown normal allowance', () => {
  for (const invalid of [undefined, null, '', '4', -1, NaN, Infinity, -Infinity, true, false, [], {}, new Number(4)]) {
    for (const bachelorProjectSelected of [false, true]) {
      assert.equal(getExtraHoursRequirement({ selectedCreditHours: invalid, allowedCreditHours: 34, bachelorProjectSelected }), null);
    }
    for (const selectedCreditHours of [0, 4]) {
      assert.equal(getExtraHoursRequirement({ selectedCreditHours, allowedCreditHours: invalid, bachelorProjectSelected: false }), null);
    }
  }
});

test('all bachelor companions require extra hours below the base and without a known GPA or allowance', () => {
  for (const allowedCreditHours of [34, 26, getAllowance({ currentSemester: 3, gpa: null }), undefined]) {
    for (const selectedCreditHours of [0, 4, 8, 35]) {
      assert.equal(getExtraHoursRequirement({ selectedCreditHours, allowedCreditHours, bachelorProjectSelected: true }), selectedCreditHours);
    }
  }
});

test('helpers do not mutate inputs or share mutable issue arrays', () => {
  const student = Object.freeze({ currentSemester: 3, gpa: 3.7 });
  const requirement = Object.freeze({ selectedCreditHours: 30, allowedCreditHours: 26, bachelorProjectSelected: false });
  assert.equal(getAllowance(student), 26);
  assert.equal(getExtraHoursRequirement(requirement), 4);
  const issues = getAllowanceIssues(student);
  issues.push('Changed');
  assert.deepEqual(getAllowanceIssues(student), []);
  assert.deepEqual(student, { currentSemester: 3, gpa: 3.7 });
  assert.deepEqual(requirement, { selectedCreditHours: 30, allowedCreditHours: 26, bachelorProjectSelected: false });
});
