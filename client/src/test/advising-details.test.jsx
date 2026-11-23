import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

function mockApi(user, handlers = {}) {
  const fetch = vi.fn(async (path, options = {}) => {
    const handler = handlers[`${options.method ?? 'GET'} ${path}`];
    if (handler) return handler(options);
    if (path === '/api/auth/me') return response({ user });
    if (path === '/api/notifications') return response({ notifications: [] });
    throw new Error(`Unexpected request: ${options.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const mount = (path) => render(
  <MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>,
);

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

describe('advising details Req 59', () => {
  it('loads and renders derived advising details', async () => {
    const admin = { _id: 'admin-id', role: 'admin', fullName: 'Mona Admin', email: 'mona@guc.edu.eg' };
    mockApi(admin, {
      'GET /api/students/64-12345': () => response({
        student: {
          id: 'student-1', studentId: '64-12345', fullName: 'Sara Ali',
          email: 'sara@student.guc.edu.eg', studentType: 'Advising', major: 'CS',
          currentSemester: 5, academicStanding: 'Good', accountStatus: 'Active',
        },
        term: null,
      }),
      'GET /api/advising-schedules/64-12345/details': () => response({
        student: {
          studentId: '64-12345', fullName: 'Sara Ali', major: 'CS',
          currentSemester: 5, academicStanding: 'Good',
        },
        advisingReasons: ['failedCourses', 'probation'],
        creditHours: 30,
        scheduleStatus: 'Ready for Student Review',
        bachelorEligibility: { eligible: true, reasons: [], failedCourses: [], incompleteCourses: [], englishIncomplete: [] },
      }),
    });
    mount('/students/64-12345');
    expect(await screen.findByRole('heading', { name: 'Advising summary' })).toBeInTheDocument();
    // The requirement's wording for each advising reason
    expect(await screen.findByText('More than two failed courses in a season, Probation')).toBeInTheDocument();
    expect(screen.getByText('30 credit hours')).toBeInTheDocument();
    expect(screen.queryByText(/Probation: 25% fewer hours/)).not.toBeInTheDocument();
    expect(screen.getByText('Ready for Student Review')).toBeInTheDocument();
    expect(screen.getByText('Eligible')).toBeInTheDocument();
  });

  it('explains the lower allowance of a probation student', async () => {
    const admin = { _id: 'admin-id', role: 'admin', fullName: 'Mona Admin', email: 'mona@guc.edu.eg' };
    mockApi(admin, {
      'GET /api/students/64-77777': () => response({
        student: {
          id: 'student-3', studentId: '64-77777', fullName: 'Nada Probation', email: 'nada@student.guc.edu.eg',
          studentType: 'Advising', major: 'CS', currentSemester: 5, academicStanding: 'Probation', accountStatus: 'Active',
        },
        term: null,
      }),
      'GET /api/advising-schedules/64-77777/details': () => response({
        student: { studentId: '64-77777', fullName: 'Nada Probation', major: 'CS', currentSemester: 5, academicStanding: 'Probation' },
        advisingReasons: ['probation'],
        creditHours: 23,
        scheduleStatus: 'Reopened',
        scheduleTerm: { season: 'Spring', academicYear: '2026/2027' },
        bachelorEligibility: { eligible: true, reasons: [], failedCourses: [], incompleteCourses: [], englishIncomplete: [] },
      }),
    });
    mount('/students/64-77777');
    expect(await screen.findByText('23 credit hours')).toBeInTheDocument();
    expect(screen.getByText('Probation: 25% fewer hours than the standard allowance, and no increase')).toBeInTheDocument();
    expect(screen.getByText('Reopened')).toBeInTheDocument();
    expect(screen.getByText('Spring 2026/2027 schedule')).toBeInTheDocument();
  });

  it('shows not eligible and missing fallbacks', async () => {
    const coordinator = { _id: 'coordinator-id', role: 'coordinator', fullName: 'Tarek', email: 'tarek@guc.edu.eg' };
    mockApi(coordinator, {
      'GET /api/students/64-54321': () => response({
        student: {
          id: 'student-2', studentId: '64-54321', fullName: 'Omar Student',
          email: 'omar@student.guc.edu.eg', studentType: 'Advising', major: 'DMET',
          currentSemester: 7, academicStanding: 'Probation', accountStatus: 'Active',
        },
        term: null,
      }),
      'GET /api/advising-schedules/64-54321/details': () => response({
        student: {
          studentId: '64-54321', fullName: 'Omar Student', major: 'DMET',
          currentSemester: 7, academicStanding: 'Probation',
        },
        advisingReasons: [],
        creditHours: null,
        scheduleStatus: null,
        bachelorEligibility: { eligible: false, reasons: ['Incomplete'], failedCourses: [], incompleteCourses: [], englishIncomplete: [] },
      }),
      'GET /api/scheduling-preferences/students/64-54321': () => response({ preferences: null }, 404),
      'GET /api/bachelor-projects/students/64-54321': () => response({ eligibility: null }),
      'GET /api/saved-drafts/students/64-54321': () => response({ items: [] }),
    });
    mount('/students/64-54321');
    expect(await screen.findByText('Not eligible')).toBeInTheDocument();
    // Why the student is not eligible
    expect(screen.getByText('Incomplete')).toBeInTheDocument();
    expect(screen.getAllByText('Not available').length).toBeGreaterThanOrEqual(2);
  });
});
