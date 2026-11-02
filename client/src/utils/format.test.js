import { describe, expect, it } from 'vitest';
import { formatCreditHours, formatDate, formatDateTime, formatEgp } from './format.js';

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
});
