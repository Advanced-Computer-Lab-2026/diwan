import { describe, expect, it } from 'vitest';
import { CUSTOM_SLOT, GUC_SLOTS, formatTimeRange, gucSlotFor, slotChoiceFor } from './guc-slots.js';

describe('GUC slots', () => {
  it('has the five standard slots in order', () => {
    expect(GUC_SLOTS.map((slot) => `${slot.startTime}-${slot.endTime}`)).toEqual([
      '08:15-09:45', '10:00-11:30', '11:45-13:15', '13:45-15:15', '15:45-17:15',
    ]);
  });

  it('matches only exact standard times', () => {
    expect(gucSlotFor('10:00', '11:30')?.number).toBe(2);
    expect(gucSlotFor('10:00', '11:00')).toBeNull();
  });

  it('picks the slot, custom, or nothing for a picker', () => {
    expect(slotChoiceFor({ startTime: '', endTime: '' })).toBe('');
    expect(slotChoiceFor({ startTime: '15:45', endTime: '17:15' })).toBe(5);
    expect(slotChoiceFor({ startTime: '09:00', endTime: '10:00' })).toBe(CUSTOM_SLOT);
    expect(slotChoiceFor({ startTime: '08:15', endTime: '09:45', custom: true })).toBe(CUSTOM_SLOT);
  });

  it('labels standard and custom ranges', () => {
    expect(formatTimeRange('08:15', '09:45')).toBe('Slot 1 (08:15–09:45)');
    expect(formatTimeRange('09:00', '10:00')).toBe('09:00–10:00');
  });
});
