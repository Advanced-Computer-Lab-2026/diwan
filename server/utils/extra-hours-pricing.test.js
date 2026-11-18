import test from 'node:test';
import assert from 'node:assert/strict';
import { getExtraHoursLimit, isProbation, priceExtraHours } from './extra-hours-pricing.js';

test('not graduating within a year: at most three hours above the standard allowance', () => {
  assert.equal(getExtraHoursLimit({ currentSemester: 7, gpa: 2 }), 31);
  assert.equal(getExtraHoursLimit({ currentSemester: 9, gpa: 2 }), 27);
});

test('nobody exceeds 34 total hours', () => {
  assert.equal(getExtraHoursLimit({ currentSemester: 3, gpa: 2 }), 34);
  assert.equal(getExtraHoursLimit({ currentSemester: 9, gpa: 2 }, { graduatingWithinYear: true }), 34);
});

test('probation students cannot get an increase, even when graduating', () => {
  assert.equal(isProbation({ gpa: 3.7 }), true);
  assert.equal(isProbation({ gpa: 3.69 }), false);
  assert.equal(isProbation({ gpa: null }), false);
  assert.equal(getExtraHoursLimit({ currentSemester: 7, gpa: 3.7 }, { graduatingWithinYear: true }), 21);
});

test('a semester without an allowance has no limit to give', () => {
  assert.equal(getExtraHoursLimit({ currentSemester: 2, gpa: 2 }), null);
});

test('repeated hours cost EGP 1,000 each and new hours EGP 800 each', () => {
  const { items, totalHours, totalCost } = priceExtraHours([
    { creditHours: 4, isRepeated: true },
    { creditHours: 2, isRepeated: false },
  ]);
  assert.deepEqual(items.map(({ pricePerHour: price, subtotal }) => [price, subtotal]), [[1000, 4000], [800, 1600]]);
  assert.equal(totalHours, 6);
  assert.equal(totalCost, 5600);
});

test('a price already recorded on a request is kept', () => {
  assert.equal(priceExtraHours([{ creditHours: 2, isRepeated: true, pricePerHour: 500 }]).totalCost, 1000);
});
