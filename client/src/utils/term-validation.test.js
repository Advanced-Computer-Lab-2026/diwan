import { describe, expect, it } from 'vitest';
import { groupTermErrors, validateTerm } from './term-validation.js';

const valid = { academicYear: '2026/2027', season: 'Winter', termStart: '2026-09-01', termEnd: '2027-01-31', teachingStart: '2026-09-02', teachingEnd: '2027-01-20', advisingDeadline: '2026-09-15', swapDeadline: '2026-09-20' };

describe('Term validation', () => {
  it('accepts the season year and all calendar boundaries', () => {
    expect(validateTerm(valid)).toEqual({});
    expect(validateTerm({ ...valid, season: 'Spring', termStart: '2027-01-01', teachingStart: '2027-01-02' })).toEqual({});
  });
  it('collects every applicable reason, including multiple reasons under one field', () => {
    const errors = validateTerm({ ...valid, termStart: '2027-03-01', termEnd: '2027-01-01', teachingStart: '2027-02-01', teachingEnd: '2027-01-20', advisingDeadline: '2027-01-15', swapDeadline: '2027-01-20' });
    expect(errors.teachingEnd).toEqual(['Teaching end must be after teaching start.', 'Teaching end must be on or before term end.']);
    expect(Object.keys(errors)).toHaveLength(6);
  });
  it('groups cumulative server messages without dropping or repeating reasons', () => {
    expect(groupTermErrors([{ path: 'season', message: 'Duplicate' }, { path: 'season', message: 'Another reason' }, { path: 'season', message: 'Duplicate' }])).toEqual({ season: ['Duplicate', 'Another reason'] });
  });
  it('rejects impossible calendar dates and validates independent fields despite missing ones', () => {
    const errors = validateTerm({ ...valid, academicYear: '', termStart: '2026-02-30', teachingEnd: '2026-01-01' });
    expect(errors.academicYear).toBeDefined();
    expect(errors.termStart).toEqual(['Term start must be a valid calendar date.']);
    expect(errors.teachingEnd).toContain('Teaching end must be after teaching start.');
  });
});
