import test from 'node:test';
import assert from 'node:assert/strict';
import { mandatorySelectionIssue } from './advising-schedule.js';

const candidates = [
  { course: { id: 'a', creditHours: 6 } },
  { course: { id: 'b', creditHours: 4 } },
];
const check = (selectedIds, allowance = 10, offeredCourseIds = ['a', 'b']) =>
  mandatorySelectionIssue({ candidates, offeredCourseIds, selectedIds, allowance });

test('a selection within the allowance is accepted', () => {
  assert.equal(check(['a', 'b']), null);
  assert.equal(check([]), null);
});

test('a course that is not mandatory is refused', () => {
  assert.match(check(['c']), /mandatory courses/);
});

test('a course without a published offering is refused', () => {
  assert.match(check(['a'], 10, ['b']), /published offering/);
});

test('mandatory hours cannot exceed the allowance', () => {
  assert.match(check(['a', 'b'], 9), /need 10 credit hours/);
});

test('a student without an allowance cannot select courses', () => {
  assert.match(check(['a'], null), /no credit-hour allowance/);
});
