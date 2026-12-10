import { describe, expect, it } from 'vitest';
import { formatCount, formatCreditHours, formatDate, formatDateTime, formatEgp, formatTimeSlot } from './format.js';

describe('display formats', () => {
  it('shows dates and times in Cairo time', () => {
    expect(formatDate('2026-01-01T23:30:00.000Z')).toBe('2 Jan 2026');
    expect(formatDateTime('2026-01-01T00:00:00.000Z')).toBe('1 Jan 2026, 02:00');
  });

  it('shows missing or invalid dates as Not available', () => {
    expect(formatDate(null)).toBe('Not available');
    expect(formatDateTime('not a date')).toBe('Not available');
  });

  it('shows money in EGP with two decimals', () => {
    expect(formatEgp(1000)).toBe('EGP 1,000.00');
    expect(formatEgp(800.5)).toBe('EGP 800.50');
    expect(formatEgp(null)).toBe('Not available');
  });

  it('shows credit hours with the right plural', () => {
    expect(formatCreditHours(1)).toBe('1 credit hour');
    expect(formatCreditHours(6)).toBe('6 credit hours');
  });

  it('counts things with the right plural', () => {
    expect(formatCount(1, 'student')).toBe('1 student');
    expect(formatCount(3, 'student')).toBe('3 students');
    expect(formatCount(0, 'weekly session')).toBe('0 weekly sessions');
  });
});

// Sprint 3 office hours
describe('formatTimeSlot', () => {
  it('shows the day and the time range in Cairo time', () => {
    expect(formatTimeSlot('2026-12-14T08:00:00.000Z', '2026-12-14T08:30:00.000Z')).toBe('Mon 14 Dec 2026, 10:00–10:30');
    expect(formatTimeSlot('2026-07-14T07:30:00.000Z', '2026-07-14T08:00:00.000Z')).toBe('Tue 14 Jul 2026, 10:30–11:00');
    expect(formatTimeSlot(null, '2026-12-14T08:30:00.000Z')).toBe('Not available');
  });
});
