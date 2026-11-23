import { describe, expect, it } from 'vitest';
import { cumulativeGpa, formatGpa, gradeDetails, passedHours, weightedGpa } from './transcript.js';

const course = (code, creditHours, grade, result = 'passed') => ({ id: code, code, creditHours, grade, result });

describe('transcript rules', () => {
  it('reads numeric and letter grades on the GUC scale', () => {
    expect(gradeDetails('2.3')).toMatchObject({ grade: 'B-', numericGrade: 2.3 });
    expect(gradeDetails('a+')).toMatchObject({ grade: 'A+', numericGrade: 0.7 });
    expect(gradeDetails(null)).toBeNull();
  });

  it('weights the GPA by credit hours and skips unattended and current courses', () => {
    expect(weightedGpa([course('A', 6, '1.0'), course('B', 2, '3.0'), course('C', 4, null, 'current'), course('D', 4, null, 'unattended')])).toBe(1.5);
    expect(weightedGpa([course('A', 4, null, 'current')])).toBeNull();
    expect(formatGpa(null)).toBe('Not available');
    expect(formatGpa(1.5)).toBe('1.50');
  });

  it('counts only passed hours', () => {
    expect(passedHours([course('A', 6, '1.0'), course('B', 2, '5.0', 'failed')])).toBe(6);
  });

  it('uses the latest attempt of a repeated course up to the chosen year', () => {
    const transcripts = [
      { academicYear: '2024/2025', terms: [{ season: 'Winter', courses: [course('CSEN 301', 4, '2.0')] }] },
      { academicYear: '2023/2024', terms: [{ season: 'Winter', courses: [course('CSEN 301', 4, '5.0', 'failed'), course('MATH 301', 4, '1.0')] }] },
    ];
    expect(cumulativeGpa(transcripts, '2023/2024')).toBe(3);
    expect(cumulativeGpa(transcripts, '2024/2025')).toBe(1.5);
  });
});
