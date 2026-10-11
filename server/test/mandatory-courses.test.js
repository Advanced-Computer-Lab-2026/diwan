import test from 'node:test';
import assert from 'node:assert/strict';
import { mandatoryCandidates } from '../utils/mandatory-courses.js';

const record = (courseId, academicYear, season, result, grade = null) => ({
  courseId, academicYear, season, result, grade,
});

test('mandatoryCandidates uses the latest record for each course', () => {
  assert.deepEqual(mandatoryCandidates([
    record('failed-course', '2025/2026', 'Spring', 'failed', 'F'),
  ]).map(({ courseId }) => courseId), ['failed-course']);
  assert.deepEqual(mandatoryCandidates([
    record('unattended-course', '2025/2026', 'Spring', 'unattended'),
  ]).map(({ courseId }) => courseId), ['unattended-course']);
  assert.deepEqual(mandatoryCandidates([
    record('course', '2025/2026', 'Spring', 'failed', 'F'),
    record('course', '2025/2026', 'Summer', 'passed', 'B'),
  ]), []);
  assert.deepEqual(mandatoryCandidates([
    record('course', '2025/2026', 'Spring', 'failed', 'F'),
    record('course', '2025/2026', 'Summer', 'current'),
  ]), []);
  assert.equal(mandatoryCandidates([
    record('course', '2025/2026', 'Spring', 'passed', 'B'),
    record('course', '2026/2027', 'Winter', 'failed', 'F'),
  ])[0].result, 'failed');
  assert.equal(mandatoryCandidates([
    record('course', '2026/2027', 'Makeup 2', 'failed', 'F'),
    record('course', '2026/2027', 'Winter', 'passed', 'B'),
  ])[0].result, 'failed');
  assert.deepEqual(mandatoryCandidates([
    record('course', '2026/2027', 'Spring', 'passed', 'B'),
    record('course', '2026/2027', 'Winter', 'failed', 'F'),
  ]), []);
  assert.deepEqual(mandatoryCandidates([
    record('first', '2025/2026', 'Spring', 'failed', 'F'),
    record('second', '2025/2026', 'Summer', 'unattended'),
    record('first', '2025/2026', 'Makeup 1', 'failed', 'F'),
    record('third', '2024/2025', 'Winter', 'passed', 'B'),
  ]).map(({ courseId }) => courseId), ['first', 'second']);
});
