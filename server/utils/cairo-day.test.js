import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cairoDayStart, nextDay } from './cairo-day.js';

test('cairoDayStart', async (t) => {
  await t.test('a winter day starts at 22:00 UTC the day before (UTC+2)', () => {
    assert.equal(cairoDayStart('2026-01-15').toISOString(), '2026-01-14T22:00:00.000Z');
  });
  await t.test('a summer-time day starts at 21:00 UTC the day before (UTC+3)', () => {
    assert.equal(cairoDayStart('2026-07-15').toISOString(), '2026-07-14T21:00:00.000Z');
  });
});

test('nextDay rolls over months and years', () => {
  assert.equal(nextDay('2026-01-31'), '2026-02-01');
  assert.equal(nextDay('2026-12-31'), '2027-01-01');
});
