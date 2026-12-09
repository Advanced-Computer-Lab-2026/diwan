import test from 'node:test';
import assert from 'node:assert/strict';
import { GPA_GRADE_VALUES, getBaseHours, parseGrade, projectGpa, summarizeProjection } from './gpa-calculator.js';

const newCourse = { id: 'new', creditHours: 6, previousGrade: null };
const failedCourse = { id: 'failed', creditHours: 4, previousGrade: 5 };

test('the grade scale runs from 0.7 to 5.0', () => {
  assert.equal(GPA_GRADE_VALUES[0], 0.7);
  assert.equal(GPA_GRADE_VALUES.at(-1), 5);
  assert.equal(GPA_GRADE_VALUES.length, 12);
});

test('recorded grades are read as numbers or letters', () => {
  assert.equal(parseGrade('2.3'), 2.3);
  assert.equal(parseGrade('5.0'), 5);
  assert.equal(parseGrade('b-'), 2.3);
  assert.equal(parseGrade(null), null);
  assert.equal(parseGrade(''), null);
  assert.equal(parseGrade('7'), null);
});

test('the base hours add the latest failed courses to the completed hours', () => {
  assert.equal(getBaseHours({ completedHours: 100, courses: [newCourse, failedCourse] }), 104);
  assert.equal(getBaseHours({ completedHours: undefined, courses: [] }), 0);
});

test('a new course adds its hours and grade', () => {
  // (2.0 * 100 + 1.0 * 6) / 106
  const gpa = projectGpa({ gpa: 2, completedHours: 100, courses: [newCourse], selections: [{ courseId: 'new', grade: 1 }] });
  assert.equal(gpa, 1.94);
});

test('a retaken failed course replaces its old grade without adding hours', () => {
  // base hours 100 + 4; (4.0 * 104 - 5 * 4 + 1.0 * 4) / 104
  const gpa = projectGpa({ gpa: 4, completedHours: 100, courses: [failedCourse], selections: [{ courseId: 'failed', grade: 1 }] });
  assert.equal(gpa, 3.85);
});

test('no selections keep the current GPA', () => {
  assert.equal(projectGpa({ gpa: 2.37, completedHours: 50, courses: [newCourse], selections: [] }), 2.37);
});

test('a student without a GPA is projected only when nothing is completed yet', () => {
  assert.equal(projectGpa({ gpa: null, completedHours: 30, courses: [newCourse], selections: [{ courseId: 'new', grade: 1 }] }), null);
  assert.equal(projectGpa({ gpa: null, completedHours: 0, courses: [newCourse], selections: [{ courseId: 'new', grade: 1.3 }] }), 1.3);
  assert.equal(projectGpa({ gpa: null, completedHours: 0, courses: [newCourse], selections: [] }), null);
});

test('an unknown course is a programming error', () => {
  assert.throws(() => projectGpa({ gpa: 2, completedHours: 10, courses: [], selections: [{ courseId: 'x', grade: 1 }] }));
});

test('the projection stays on the GUC scale', () => {
  // The recorded fail is worse than the stored GPA explains, so the raw result would go below 0.7
  const gpa = projectGpa({ gpa: 0.7, completedHours: 0, courses: [failedCourse], selections: [{ courseId: 'failed', grade: 0.7 }] });
  assert.equal(gpa, 0.7);
});

test('the summary shows leaving probation and the larger allowance', () => {
  const student = { gpa: 3.8, currentSemester: 4, studentType: 'Advising', advisingReasons: ['probation', 'unattendedCourses'] };
  const summary = summarizeProjection({ student, projectedGpa: 3.69 });
  assert.deepEqual(summary.current, { gpa: 3.8, standing: 'Probation', allowance: 23 });
  assert.deepEqual(summary.projected, { gpa: 3.69, standing: 'Good', allowance: 30 });
  assert.equal(summary.nextSemester, 5);
  assert.deepEqual(summary.otherAdvisingReasons, ['unattendedCourses']);
});

test('the summary treats exactly 3.70 as probation', () => {
  const summary = summarizeProjection({ student: { gpa: 2, currentSemester: 6, studentType: 'Normal' }, projectedGpa: 3.7 });
  assert.equal(summary.projected.standing, 'Probation');
  assert.equal(summary.projected.allowance, 21);
  assert.deepEqual(summary.otherAdvisingReasons, []);
});

test('the summary handles a student without a GPA', () => {
  const summary = summarizeProjection({ student: { gpa: null, currentSemester: 1, studentType: 'Normal' }, projectedGpa: null });
  assert.deepEqual(summary.current, { gpa: null, standing: null, allowance: null });
  assert.deepEqual(summary.projected, { gpa: null, standing: null, allowance: null });
});
