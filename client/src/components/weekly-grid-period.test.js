import { describe, expect, it } from 'vitest';
import { PERIODS, periodOf } from './weekly-grid.jsx';

describe('periodOf', () => {
  it('places a standard slot start in that period', () => {
    expect(periodOf('08:15')).toBe(PERIODS[0]);
    expect(periodOf('10:00')).toBe(PERIODS[1]);
    expect(periodOf('15:45')).toBe(PERIODS[4]);
  });

  it('places a custom time between slots in the next period', () => {
    expect(periodOf('09:50')).toBe(PERIODS[1]);
    expect(periodOf('13:20')).toBe(PERIODS[3]);
  });

  it('places a time before the first slot in the first period', () => {
    expect(periodOf('07:00')).toBe(PERIODS[0]);
  });

  it('places a time at or after the last end in the last period', () => {
    expect(periodOf('17:15')).toBe(PERIODS[4]);
    expect(periodOf('18:00')).toBe(PERIODS[4]);
  });
});
