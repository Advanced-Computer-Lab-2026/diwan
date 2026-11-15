import test from 'node:test';
import assert from 'node:assert/strict';
import { getDraftSaveMetadata } from './draft-save-metadata.js';

test('missing schedules have no invented save identity or timestamp', () => {
  for (const schedule of [undefined, null, {}]) {
    assert.deepEqual(getDraftSaveMetadata(schedule), { id: null, lastSavedAt: null });
  }
});

test('stored Date and ISO timestamps are returned as UTC without changing the input', () => {
  for (const updatedAt of [new Date('2026-01-02T10:34:56.789Z'), '2026-01-02T12:34:56.789+02:00']) {
    const schedule = Object.freeze({ _id: 'saved-draft', updatedAt });
    assert.deepEqual(getDraftSaveMetadata(schedule), { id: 'saved-draft', lastSavedAt: '2026-01-02T10:34:56.789Z' });
    assert.equal(schedule.updatedAt, updatedAt);
  }
});

test('malformed scalar or structured values remain unknown, never a fabricated epoch', () => {
  for (const updatedAt of [undefined, null, '', 'invalid', '0', '2026-01-02', false, true, 0, 1, NaN, Infinity, {}, [], new Date(NaN)]) {
    assert.deepEqual(getDraftSaveMetadata({ _id: 'draft', updatedAt }), { id: 'draft', lastSavedAt: null });
  }
});

test('an actual persisted epoch Date is distinct from an invalid numeric timestamp', () => {
  assert.equal(getDraftSaveMetadata({ _id: 'draft', updatedAt: new Date(0) }).lastSavedAt, '1970-01-01T00:00:00.000Z');
  assert.equal(getDraftSaveMetadata({ _id: 'draft', updatedAt: 0 }).lastSavedAt, null);
});

test('invalid calendar dates and rolled-over clock values never fabricate a save time', () => {
  for (const updatedAt of ['2026-02-29T10:00:00Z', '2026-02-30T10:00:00Z', '2026-04-31T10:00:00+02:00',
    '2026-00-01T10:00:00Z', '2026-13-01T10:00:00Z', '2026-01-00T10:00:00Z',
    '2026-01-02T24:00:00Z', '2026-01-02T10:60:00Z', '2026-01-02T10:00:60Z']) {
    assert.equal(getDraftSaveMetadata({ _id: 'draft', updatedAt }).lastSavedAt, null);
  }
  assert.equal(getDraftSaveMetadata({ _id: 'draft', updatedAt: '2024-02-29T00:00:00+02:00' }).lastSavedAt,
    '2024-02-28T22:00:00.000Z');
});
