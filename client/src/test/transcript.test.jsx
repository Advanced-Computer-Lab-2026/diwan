import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { TranscriptYear } from '../components/transcript-year.jsx';

const course = (id, code, creditHours, grade, result = 'passed') => ({ id, code, name: `Course ${code}`, creditHours, grade, result });
const transcripts = [
  {
    academicYear: '2024/2025',
    terms: [
      { season: 'Winter', name: 'Winter 2024/2025', courses: [course('r1', 'CSEN 301', 6, '1.0'), course('r2', 'MATH 301', 2, '3.0')] },
      { season: 'Spring', name: 'Spring 2024/2025', courses: [course('r3', 'CSEN 401', 4, '5.0', 'failed'), course('r4', 'CSEN 402', 4, null, 'current')] },
    ],
  },
];

// Sprint 1 feedback: the transcript shows a whole study year like the GUC portal
describe('transcript year', () => {
  it('shows every term of the year with letter and numeric grades and a semester GPA', () => {
    render(<TranscriptYear transcripts={transcripts} transcript={transcripts[0]} />);
    const winter = screen.getByRole('region', { name: 'Winter 2024/2025 results' });
    expect(within(winter).getByText('A')).toBeInTheDocument();
    expect(within(winter).getByText('C')).toBeInTheDocument();
    expect(within(winter).getByText('1.50')).toBeInTheDocument();
    const spring = screen.getByRole('region', { name: 'Spring 2024/2025 results' });
    expect(within(spring).getByText('F')).toBeInTheDocument();
    expect(within(spring).getByText('In progress')).toBeInTheDocument();
    expect(within(spring).getByText('5.00')).toBeInTheDocument();
  });

  it('summarises the year and cumulative GPA', () => {
    render(<TranscriptYear transcripts={transcripts} transcript={transcripts[0]} />);
    // (6 * 1.0 + 2 * 3.0 + 4 * 5.0) / 12 = 2.67
    expect(screen.getByText('Year GPA').nextSibling).toHaveTextContent('2.67');
    expect(screen.getByText('Cumulative GPA').nextSibling).toHaveTextContent('2.67');
    expect(screen.getByText('Hours passed this year').nextSibling).toHaveTextContent('8');
  });
});
