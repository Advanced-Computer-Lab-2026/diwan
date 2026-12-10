import test from 'node:test';
import assert from 'node:assert/strict';
import { ADVISOR_VIEW_MIN_RATINGS, canAdvisorSeeFeedback, ratingBlocker, summarizeRatings } from './advising-feedback.js';

test('a student rates only a processed schedule with an assigned advisor', () => {
  const advisorId = 'a1';
  assert.equal(ratingBlocker({ schedule: { status: 'Processed' }, advisorId }), null);
  assert.match(ratingBlocker({ schedule: null, advisorId }), /no schedule this term/);
  assert.match(ratingBlocker({ schedule: { status: 'Ready for Student Review' }, advisorId }), /once your schedule is processed/);
  assert.match(ratingBlocker({ schedule: { status: 'Processed' }, advisorId: null }), /no assigned advisor/);
});

test('a reopened schedule pauses edits, and an existing rating keeps its advisor', () => {
  const existing = { rating: 4 };
  assert.match(ratingBlocker({ schedule: { status: 'Draft' }, advisorId: 'a1', existing }), /reopened/);
  // Editing does not need an advisor now: the rating keeps the one it was given for
  assert.equal(ratingBlocker({ schedule: { status: 'Processed' }, advisorId: null, existing }), null);
});

test('ratings average to one decimal with their count and latest date', () => {
  assert.deepEqual(summarizeRatings([]), { average: null, count: 0, latestAt: null });
  const summary = summarizeRatings([
    { rating: 5, updatedAt: '2026-12-01T10:00:00.000Z' },
    { rating: 4, updatedAt: '2026-12-05T10:00:00.000Z' },
    { rating: 4, updatedAt: '2026-12-03T10:00:00.000Z' },
  ]);
  assert.equal(summary.average, 4.3);
  assert.equal(summary.count, 3);
  assert.equal(summary.latestAt.toISOString(), '2026-12-05T10:00:00.000Z');
});

test('advisors see their feedback only from three ratings', () => {
  assert.equal(ADVISOR_VIEW_MIN_RATINGS, 3);
  assert.equal(canAdvisorSeeFeedback(2), false);
  assert.equal(canAdvisorSeeFeedback(3), true);
});
