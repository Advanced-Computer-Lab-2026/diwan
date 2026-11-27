import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCount } from './plural.js';

test('counts things with the right plural', () => {
  assert.equal(formatCount(1, 'offering'), '1 offering');
  assert.equal(formatCount(4, 'offering'), '4 offerings');
  assert.equal(formatCount(2, 'student schedule'), '2 student schedules');
});
