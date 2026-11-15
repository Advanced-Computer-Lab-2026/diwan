import test from 'node:test';
import assert from 'node:assert/strict';
import { getActivatedExtraHours, isExtraHoursActive, isExtraHoursPayable } from './extra-hours-activation.js';

const request = (settlementStatus, courses = [{ courseId: 'a', creditHours: 2 }], status = 'Approved') => ({ status, settlementStatus, courses });

test('only an approved request awaiting a choice or after a failed payment can be settled', () => {
  assert.equal(isExtraHoursPayable(request('Awaiting Payment Choice')), true);
  assert.equal(isExtraHoursPayable(request('Failed')), true);
  for (const status of ['Paid', 'Deferred to Next Installment', 'Cancelled', 'Refunded', null]) {
    assert.equal(isExtraHoursPayable(request(status)), false, status);
  }
  assert.equal(isExtraHoursPayable(request('Awaiting Payment Choice', [], 'Pending')), false);
});

test('approval alone activates nothing; paying or deferring does', () => {
  assert.equal(isExtraHoursActive(request('Awaiting Payment Choice')), false);
  assert.equal(isExtraHoursActive(request('Paid')), true);
  assert.equal(isExtraHoursActive(request('Deferred to Next Installment')), true);
  assert.equal(isExtraHoursActive(request('Refunded')), false);
  assert.equal(isExtraHoursActive(request('Cancelled')), false);
  assert.equal(isExtraHoursActive(request('Paid', [], 'Withdrawn')), false);
});

test('activated hours add up the paid and deferred requests only', () => {
  const activated = getActivatedExtraHours([
    request('Paid', [{ courseId: 'a', creditHours: 2 }, { courseId: { _id: 'b' }, creditHours: 4 }]),
    request('Deferred to Next Installment', [{ courseId: 'c', creditHours: 1 }]),
    request('Awaiting Payment Choice', [{ courseId: 'd', creditHours: 3 }]),
    request('Refunded', [{ courseId: 'e', creditHours: 3 }]),
  ]);
  assert.deepEqual(activated, { creditHours: 7, courseIds: ['a', 'b', 'c'] });
  assert.deepEqual(getActivatedExtraHours([]), { creditHours: 0, courseIds: [] });
});
