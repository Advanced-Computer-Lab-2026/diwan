import test from 'node:test';
import assert from 'node:assert/strict';
import { getAllowance, getStandardAllowance } from './credit-hours.js';

test('standard allowance follows the semester bands', () => {
  assert.equal(getStandardAllowance(3), 34);
  assert.equal(getStandardAllowance(6), 30);
  assert.equal(getStandardAllowance(7), 28);
  assert.equal(getStandardAllowance(9), 24);
  assert.equal(getStandardAllowance(2), null);
});

test('probation removes 25% of the hours, rounded up', () => {
  assert.equal(getAllowance({ currentSemester: 7, gpa: 3.7 }), 21);
  assert.equal(getAllowance({ currentSemester: 5, gpa: 4.2 }), 23);
  assert.equal(getAllowance({ currentSemester: 5, gpa: 2.1 }), 30);
  assert.equal(getAllowance({ currentSemester: 5, gpa: null }), 30);
});
