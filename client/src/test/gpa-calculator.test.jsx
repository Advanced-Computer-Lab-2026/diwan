import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';
import { getNavigation } from '../config/navigation.js';
import { canUseGpaCalculator } from '../services/access.js';
import { BELL_REQUEST, pageCalls } from './shell-requests.js';

const advisingStudent = {
  _id: 'student-id', role: 'student', studentType: 'Advising', studentId: '64-10001',
  fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg',
};
const normalStudent = { ...advisingStudent, studentType: 'Normal', studentId: '64-10002', fullName: 'Omar Adel' };
const advisor = { _id: 'advisor-id', role: 'advisor', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg' };

const grades = [
  { grade: 0.7, letter: 'A+' }, { grade: 1, letter: 'A' }, { grade: 1.3, letter: 'A-' }, { grade: 1.7, letter: 'B+' },
  { grade: 2, letter: 'B' }, { grade: 2.3, letter: 'B-' }, { grade: 2.7, letter: 'C+' }, { grade: 3, letter: 'C' },
  { grade: 3.3, letter: 'C-' }, { grade: 3.7, letter: 'D+' }, { grade: 4, letter: 'D' }, { grade: 5, letter: 'F' },
];
const courses = [
  { id: 'course-current', code: 'CSEN 403', name: 'Software Engineering', creditHours: 4, current: true, previousGrade: null },
  { id: 'course-failed', code: 'CSEN 401', name: 'Computer Programming Lab', creditHours: 4, current: false, previousGrade: 5 },
  { id: 'course-new', code: 'CSEN 404', name: 'Databases', creditHours: 6, current: false, previousGrade: null },
];
const calculator = (student, overrides = {}) => ({
  student: { studentId: student.studentId, studentType: student.studentType, currentSemester: 4, gpa: 3.8, completedHours: 96 },
  courses,
  grades,
  projection: {
    current: { gpa: 3.8, standing: 'Probation', allowance: 23 },
    projected: { gpa: 3.8, standing: 'Probation', allowance: 23 },
    nextSemester: 5,
    otherAdvisingReasons: ['unattendedCourses'],
  },
  ...overrides,
});
const leavingProbation = {
  current: { gpa: 3.8, standing: 'Probation', allowance: 23 },
  projected: { gpa: 3.4, standing: 'Good', allowance: 30 },
  nextSemester: 5,
  otherAdvisingReasons: ['unattendedCourses'],
};

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

// routes: { 'GET /api/...': (options) => response(...) }. Unknown calls fail the test loudly
function mockApi(user, routes = {}) {
  const fetch = vi.fn(async (path, options = {}) => {
    const handler = routes[`${options.method ?? 'GET'} ${path}`];
    if (handler) return handler(options);
    if (path === '/api/auth/me') return response({ user });
    if (path === BELL_REQUEST) return response({ count: 0 });
    throw new Error(`Unexpected request: ${options.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const mount = (path) => render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
const chooseGrade = (code, grade) => fireEvent.change(screen.getByLabelText(`Expected grade for ${code}`), { target: { value: grade } });

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Sprint 3 GPA calculator
describe('GPA calculator', () => {
  it('shows the current standing and splits current courses from retakes and later courses', async () => {
    mockApi(advisingStudent, { 'GET /api/gpa-calculator/me': () => response(calculator(advisingStudent)) });
    mount('/gpa-calculator');
    expect(await screen.findByRole('heading', { name: 'GPA calculator' })).toBeInTheDocument();
    const current = (await screen.findByRole('heading', { name: 'Your current standing' })).closest('section');
    expect(within(current).getByText('3.80')).toBeInTheDocument();
    expect(within(current).getByText('Probation')).toBeInTheDocument();
    expect(within(current).getByText('23 credit hours')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Current courses' })).getByText('CSEN 403')).toBeInTheDocument();
    const later = screen.getByRole('region', { name: 'Retakes and later courses' });
    expect(within(later).getByText('Retake (failed with 5.0)')).toBeInTheDocument();
    expect(within(later).getByText('New course')).toBeInTheDocument();
    expect(within(screen.getByLabelText('Expected grade for CSEN 404')).getByRole('option', { name: '1.3 (A-)' })).toBeInTheDocument();
  });

  it('sends the chosen grades and explains leaving probation while other advising reasons remain', async () => {
    const fetch = mockApi(advisingStudent, {
      'GET /api/gpa-calculator/me': () => response(calculator(advisingStudent)),
      'POST /api/gpa-calculator/me/preview': () => response({ projection: leavingProbation }),
    });
    mount('/gpa-calculator');
    await screen.findByLabelText('Expected grade for CSEN 401');
    chooseGrade('CSEN 401', '1');
    chooseGrade('CSEN 404', '1.3');
    fireEvent.click(screen.getByRole('button', { name: 'Calculate GPA' }));
    const result = (await screen.findByRole('heading', { name: 'Your projected GPA' })).closest('section');
    expect(within(result).getByText('3.40')).toBeInTheDocument();
    expect(within(result).getByText('Good')).toBeInTheDocument();
    expect(within(result).getByText(/You would leave probation/)).toBeInTheDocument();
    expect(within(result).getByText(/still be in advising because of: Unattended courses/)).toBeInTheDocument();
    const [, options] = pageCalls(fetch).find(([path]) => path === '/api/gpa-calculator/me/preview');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({ courses: [{ courseId: 'course-failed', grade: 1 }, { courseId: 'course-new', grade: 1.3 }] });
  });

  it('warns a normal student that the grades would put them on probation', async () => {
    mockApi(normalStudent, {
      'GET /api/gpa-calculator/me': () => response(calculator(normalStudent, {
        projection: { current: { gpa: 3.6, standing: 'Good', allowance: 30 }, projected: { gpa: 3.6, standing: 'Good', allowance: 30 }, nextSemester: 6, otherAdvisingReasons: [] },
      })),
      'POST /api/gpa-calculator/me/preview': () => response({
        projection: { current: { gpa: 3.6, standing: 'Good', allowance: 30 }, projected: { gpa: 3.73, standing: 'Probation', allowance: 23 }, nextSemester: 6, otherAdvisingReasons: [] },
      }),
    });
    mount('/gpa-calculator');
    await screen.findByLabelText('Expected grade for CSEN 404');
    chooseGrade('CSEN 404', '5');
    fireEvent.click(screen.getByRole('button', { name: 'Calculate GPA' }));
    expect(await screen.findByText(/would put you on probation .* drop to 23 credit hours\. Probation is a reason for advising\./)).toBeInTheDocument();
  });

  it('asks for a grade before calculating and does not call the server', async () => {
    const fetch = mockApi(advisingStudent, { 'GET /api/gpa-calculator/me': () => response(calculator(advisingStudent)) });
    mount('/gpa-calculator');
    fireEvent.click(await screen.findByRole('button', { name: 'Calculate GPA' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose an expected grade for at least one course.');
    expect(pageCalls(fetch).some(([path]) => path === '/api/gpa-calculator/me/preview')).toBe(false);
  });

  it('shows the server message and keeps the chosen grades', async () => {
    mockApi(advisingStudent, {
      'GET /api/gpa-calculator/me': () => response(calculator(advisingStudent)),
      'POST /api/gpa-calculator/me/preview': () => response({ message: 'Your GPA has not been recorded yet, so it cannot be projected' }, 409),
    });
    mount('/gpa-calculator');
    await screen.findByLabelText('Expected grade for CSEN 404');
    chooseGrade('CSEN 404', '2');
    fireEvent.click(screen.getByRole('button', { name: 'Calculate GPA' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Your GPA has not been recorded yet');
    expect(screen.getByLabelText('Expected grade for CSEN 404')).toHaveValue('2');
  });

  it('hides an old result when a grade changes and clears every grade', async () => {
    mockApi(advisingStudent, {
      'GET /api/gpa-calculator/me': () => response(calculator(advisingStudent)),
      'POST /api/gpa-calculator/me/preview': () => response({ projection: leavingProbation }),
    });
    mount('/gpa-calculator');
    await screen.findByLabelText('Expected grade for CSEN 401');
    chooseGrade('CSEN 401', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Calculate GPA' }));
    await screen.findByRole('heading', { name: 'Your projected GPA' });
    chooseGrade('CSEN 401', '2');
    expect(screen.queryByRole('heading', { name: 'Your projected GPA' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear grades' }));
    expect(screen.getByLabelText('Expected grade for CSEN 401')).toHaveValue('');
  });

  it('updates the projection as the student picks and changes a grade', async () => {
    mockApi(advisingStudent, {
      'GET /api/gpa-calculator/me': () => response(calculator(advisingStudent)),
      'POST /api/gpa-calculator/me/preview': ({ body }) => {
        const [{ grade }] = JSON.parse(body).courses;
        const gpa = { 1: 3.64, 2: 3.68 }[grade];
        return response({ projection: { ...leavingProbation, projected: { gpa, standing: 'Good', allowance: 30 } } });
      },
    });
    mount('/gpa-calculator');
    await screen.findByLabelText('Expected grade for CSEN 401');
    chooseGrade('CSEN 401', '1');
    const result = await screen.findByRole('region', { name: 'Your projected GPA' });
    expect(within(result).getByText('3.64')).toBeInTheDocument();
    chooseGrade('CSEN 401', '2');
    expect(await screen.findByText('3.68')).toBeInTheDocument();
  });

  it('shows the continuing transfer reason when an advising student stays in good standing', async () => {
    const standing = { gpa: 2, standing: 'Good', allowance: 30 };
    const projection = { current: standing, projected: standing, nextSemester: 5, otherAdvisingReasons: ['transfer'] };
    const data = calculator(advisingStudent, { projection });
    data.student.gpa = standing.gpa;
    mockApi(advisingStudent, {
      'GET /api/gpa-calculator/me': () => response(data),
      'POST /api/gpa-calculator/me/preview': () => response({ projection }),
    });
    mount('/gpa-calculator');
    await screen.findByLabelText('Expected grade for CSEN 404');
    chooseGrade('CSEN 404', '2');
    fireEvent.click(screen.getByRole('button', { name: 'Calculate GPA' }));
    const result = await screen.findByRole('region', { name: 'Your projected GPA' });
    expect(result).toHaveTextContent(/transfer/i);
  });

  it('tells a student without a recorded GPA why it cannot be projected', async () => {
    mockApi(normalStudent, {
      'GET /api/gpa-calculator/me': () => response(calculator(normalStudent, {
        student: { studentId: '64-10002', studentType: 'Normal', currentSemester: 3, gpa: null, completedHours: 30 },
        projection: { current: { gpa: null, standing: null, allowance: null }, projected: { gpa: null, standing: null, allowance: null }, nextSemester: 4, otherAdvisingReasons: [] },
      })),
    });
    mount('/gpa-calculator');
    expect(await screen.findByText(/Your GPA has not been recorded yet/)).toBeInTheDocument();
  });

  it('is offered to both student types only', async () => {
    for (const role of ['normal-student', 'advising-student']) {
      expect(canUseGpaCalculator({ role })).toBe(true);
      expect(getNavigation({ role, studentId: '64-10001' }).some((item) => item.to === '/gpa-calculator')).toBe(true);
    }
    for (const role of ['advisor', 'coordinator', 'administrator']) {
      expect(canUseGpaCalculator({ role })).toBe(false);
      expect(getNavigation({ role }).some((item) => item.to === '/gpa-calculator')).toBe(false);
    }
  });

  it('denies staff the page', async () => {
    const fetch = mockApi(advisor);
    mount('/gpa-calculator');
    expect(await screen.findByRole('heading', { name: 'This page is not available to your role.' })).toBeInTheDocument();
    expect(pageCalls(fetch).some(([path]) => path.startsWith('/api/gpa-calculator'))).toBe(false);
  });
});
