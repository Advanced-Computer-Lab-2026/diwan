import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isLatestSemester,
  isProbationGpa,
  isProbationWarningDue,
  previousSemester,
  probationStreak,
  semesterIndex,
  sortBySemester,
} from './probation.js';

const semester = (academicYear, season, gpa) => ({ academicYear, season, gpa });

test('probation is a GPA of 3.70 or above', () => {
  assert.equal(isProbationGpa(3.7), true);
  assert.equal(isProbationGpa(4.2), true);
  assert.equal(isProbationGpa(3.69), false);
  assert.equal(isProbationGpa(0.7), false);
});

test('semesters run Winter, Spring, Summer, then the next Winter', () => {
  const order = [
    semester('2025/2026', 'Winter'), semester('2025/2026', 'Spring'), semester('2025/2026', 'Summer'), semester('2026/2027', 'Winter'),
  ];
  assert.deepEqual(order.map(semesterIndex), [6075, 6076, 6077, 6078]);
  assert.deepEqual(sortBySemester([...order].reverse()), order);
  assert.deepEqual(previousSemester(order, order[3]), order[2]);
  assert.equal(previousSemester(order, order[0]), null);
});

test('counts probation semesters in a row, and a missing semester breaks the run', () => {
  const records = [
    semester('2025/2026', 'Winter', 3.8), semester('2025/2026', 'Spring', 3.9), semester('2025/2026', 'Summer', 3.75),
    semester('2026/2027', 'Spring', 4.0),
  ];
  assert.equal(probationStreak(records, records[2]), 3);
  assert.equal(probationStreak(records, records[1]), 2);
  // 2026/2027 Winter was never recorded
  assert.equal(probationStreak(records, records[3]), 1);
  assert.equal(probationStreak([semester('2025/2026', 'Winter', 2.1)], semester('2025/2026', 'Winter', 2.1)), 0);
});

test('Summer is optional: a Spring and the next Winter without a Summer are consecutive', () => {
  const spring = semester('2025/2026', 'Spring', 3.8);
  const winter = semester('2026/2027', 'Winter', 3.9);
  assert.deepEqual(previousSemester([spring, winter], winter), spring);
  assert.equal(probationStreak([spring, winter], winter), 2);
  assert.equal(isProbationWarningDue([spring, winter], winter), true);
  // A recorded Summer counts as a semester of its own
  const goodSummer = semester('2025/2026', 'Summer', 2.5);
  assert.equal(isProbationWarningDue([spring, goodSummer, winter], winter), false);
  // A missing Spring still breaks the run
  assert.equal(probationStreak([semester('2025/2026', 'Winter', 3.8), semester('2025/2026', 'Summer', 3.8)], semester('2025/2026', 'Summer', 3.8)), 1);
});

test('the warning is due only for the latest semester, on exactly the second probation semester in a row', () => {
  const winter = semester('2025/2026', 'Winter', 3.8);
  const spring = semester('2025/2026', 'Spring', 3.9);
  const summer = semester('2025/2026', 'Summer', 3.75);
  assert.equal(isProbationWarningDue([winter], winter), false);
  assert.equal(isProbationWarningDue([winter, spring], spring), true);
  assert.equal(isProbationWarningDue([winter, spring, summer], summer), false);
  // Correcting an older semester does not warn about the past
  assert.equal(isProbationWarningDue([winter, spring, summer], spring), false);
  assert.equal(isLatestSemester([winter, spring], winter), false);
  // Leaving probation in between restarts the count
  assert.equal(isProbationWarningDue([winter, semester('2025/2026', 'Spring', 3.2), summer], summer), false);
});
