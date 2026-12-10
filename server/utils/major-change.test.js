import test from 'node:test';
import assert from 'node:assert/strict';
import { approvalBlocker, approvalUpdate, compareMajors, majorChangeMessages, passedCourseIds, requestBlocker } from './major-change.js';

const course = (id, code, creditHours, studyPlan) => ({ _id: id, code, name: `${code} name`, creditHours, studyPlan });
// Shared semester 1 course, a CS-only and a DMET-only semester 5 course, and a shared semester 6 one
const courses = [
  course('a', 'MATH 101', 6, [{ major: 'CS', semester: 1 }, { major: 'DMET', semester: 1 }]),
  course('b', 'CSEN 501', 4, [{ major: 'CS', semester: 5 }]),
  course('c', 'DMET 501', 6, [{ major: 'DMET', semester: 5 }]),
  course('d', 'CSEN 601', 4, [{ major: 'CS', semester: 6 }, { major: 'DMET', semester: 7 }]),
];

test('passed courses come from the academic record when there is one', () => {
  const records = [{ courseId: 'a', result: 'passed' }, { courseId: 'b', result: 'failed' }, { courseId: 'd', result: 'current' }];
  assert.deepEqual([...passedCourseIds({ records, courses, major: 'CS', currentSemester: 6 })], ['a']);
});

test('without a record, the own plan below the current semester counts as passed', () => {
  assert.deepEqual([...passedCourseIds({ courses, major: 'CS', currentSemester: 6 })].sort(), ['a', 'b']);
  assert.deepEqual([...passedCourseIds({ courses, major: null, currentSemester: 3 })], []);
});

test('switching keeps shared courses, loses major-only ones, and lists the new courses', () => {
  const comparison = compareMajors({ courses, passedIds: new Set(['a', 'b']), fromMajor: 'CS', toMajor: 'DMET' });
  assert.deepEqual(comparison.kept.map(({ code }) => code), ['MATH 101']);
  assert.deepEqual(comparison.lost.map(({ code, semester }) => [code, semester]), [['CSEN 501', 5]]);
  assert.deepEqual(comparison.added.map(({ code, semester }) => [code, semester]), [['DMET 501', 5]]);
  assert.deepEqual(comparison.dropped, []);
  assert.equal(comparison.keptHours, 6);
  assert.equal(comparison.lostHours, 4);
  // CS still needs CSEN 601 (4); DMET needs DMET 501 and CSEN 601 (10)
  assert.deepEqual(comparison.remainingHours, { current: 4, target: 10 });
  // CSEN 601 is in both plans, so it is shown with the DMET semester in the new plan
  assert.equal(comparison.added.some(({ code }) => code === 'CSEN 601'), false);
});

test('a course not yet passed that only the old major needs is listed as dropped', () => {
  const comparison = compareMajors({ courses, passedIds: new Set(['a']), fromMajor: 'CS', toMajor: 'DMET' });
  assert.deepEqual(comparison.dropped.map(({ code }) => code), ['CSEN 501']);
  assert.deepEqual(comparison.lost, []);
});

test('declaring a major has no current plan to compare with', () => {
  const comparison = compareMajors({ courses, passedIds: new Set(['a']), fromMajor: null, toMajor: 'CS' });
  assert.deepEqual(comparison.kept.map(({ code }) => code), ['MATH 101']);
  assert.deepEqual(comparison.added.map(({ code }) => code), ['CSEN 501', 'CSEN 601']);
  assert.deepEqual(comparison.remainingHours, { current: null, target: 8 });
});

test('a switch is allowed up to semester 6, declaring at any semester', () => {
  assert.equal(requestBlocker({ student: { major: 'CS', currentSemester: 6 }, toMajor: 'DMET' }), null);
  assert.match(requestBlocker({ student: { major: 'CS', currentSemester: 7 }, toMajor: 'DMET' }), /up to semester 6\. You are in semester 7/);
  assert.equal(requestBlocker({ student: { major: null, currentSemester: 9 }, toMajor: 'CS' }), null);
  assert.equal(requestBlocker({ student: { major: 'CS', currentSemester: 3 }, toMajor: 'CS' }), 'You are already in CS.');
  assert.equal(requestBlocker({ student: { major: 'CS', currentSemester: 3 }, toMajor: 'MATH' }), 'Choose CS or DMET.');
  assert.match(requestBlocker({ student: { major: 'CS', currentSemester: 8 }, toMajor: 'DMET', forStaff: true }), /The student is in semester 8/);
});

test('approval waits for the term to end and for the major to be unchanged', () => {
  const student = { major: 'CS', currentSemester: 4 };
  const request = { fromMajor: 'CS', toMajor: 'DMET' };
  assert.equal(approvalBlocker({ student, request, hasScheduleThisTerm: false }), null);
  assert.match(approvalBlocker({ student, request, hasScheduleThisTerm: true }), /already has a schedule this term/);
  assert.match(approvalBlocker({ student: { ...student, major: 'DMET' }, request, hasScheduleThisTerm: false }), /major changed/);
  assert.equal(approvalBlocker({ student: { major: null, currentSemester: 3 }, request: { fromMajor: null, toMajor: 'CS' }, hasScheduleThisTerm: false }), null);
});

test('a switch makes the student an advising transfer student; declaring removes the undeclared reason', () => {
  assert.deepEqual(approvalUpdate({ fromMajor: 'CS', toMajor: 'DMET' }), {
    $set: { major: 'DMET', studentType: 'Advising' }, $addToSet: { advisingReasons: 'transfer' },
  });
  assert.deepEqual(approvalUpdate({ fromMajor: null, toMajor: 'CS' }), {
    $set: { major: 'CS' }, $pull: { advisingReasons: 'undeclaredMajor' },
  });
});

test('notification wording names the student and the decision', () => {
  const student = { fullName: 'Sara Ali', studentId: '64-12345' };
  assert.equal(majorChangeMessages.requested({ student, fromMajor: 'CS', toMajor: 'DMET' }).message, 'Sara Ali (64-12345) asked to switch from CS to DMET.');
  assert.equal(majorChangeMessages.requested({ student, fromMajor: null, toMajor: 'CS' }).message, 'Sara Ali (64-12345) asked to declare CS as their major.');
  assert.match(majorChangeMessages.decided({ decision: 'Approved', fromMajor: 'CS', toMajor: 'DMET' }).message, /now DMET\. You are now an advising student/);
  assert.equal(majorChangeMessages.decided({ decision: 'Approved', fromMajor: null, toMajor: 'CS' }).message,
    'Your request to declare CS as your major was approved. Your major is now CS.');
  assert.equal(majorChangeMessages.decided({ decision: 'Rejected', fromMajor: 'CS', toMajor: 'DMET', responseNote: 'Too late.' }).message,
    'Your request to switch from CS to DMET was rejected. Your major stays CS. Note: Too late.');
  assert.equal(majorChangeMessages.decided({ decision: 'Rejected', fromMajor: 'CS', toMajor: 'DMET' }).subject, 'Your major-change request was rejected');
});
