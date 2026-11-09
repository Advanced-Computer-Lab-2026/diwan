import test from 'node:test';
import assert from 'node:assert/strict';
import { removalReasonIssue } from './mandatory-course-removals.js';

const check = (reason, completedHours = 100, failedCourseCount = 1) => removalReasonIssue({ reason, completedHours, failedCourseCount });

test('deferral needs more than 157 completed hours', () => {
  assert.match(check('Completed more than 157 hours', 157), /more than 157/);
  assert.equal(check('Completed more than 157 hours', 158), null);
});

test('a second makeup needs one or two failed courses', () => {
  assert.match(check('Second-makeup eligibility', 100, 0), /one or two/);
  assert.equal(check('Second-makeup eligibility', 100, 1), null);
  assert.equal(check('Second-makeup eligibility', 100, 2), null);
  assert.match(check('Second-makeup eligibility', 100, 3), /one or two/);
});

test('a first makeup and a restricted pair have no automatic check', () => {
  assert.equal(check('First-makeup eligibility', 0, 0), null);
  assert.equal(check('Restricted course pair', 0, 0), null);
});
