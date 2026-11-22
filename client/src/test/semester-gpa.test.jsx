import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const admin = { _id: 'admin-id', role: 'admin', fullName: 'Admin User', email: 'admin@guc.edu.eg' };
const coordinator = { ...admin, _id: 'coordinator-id', role: 'coordinator' };
const student = {
  id: 'mongo-sara', studentId: '64-10001', fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg', studentType: 'Advising',
  major: 'CS', currentSemester: 5, advisor: null, advisingReasons: ['probation'], academicStanding: 'Good', accountStatus: 'Active',
  workflowStatus: null, blockingStep: null, lastUpdated: null,
};
const winter = { id: 'gpa-1', academicYear: '2025/2026', season: 'Winter', gpa: 3.8, standing: 'Probation', probationWarningSentAt: null, updatedAt: '2026-02-01T10:00:00.000Z' };
const spring = { ...winter, id: 'gpa-2', season: 'Spring', gpa: 3.9, probationWarningSentAt: '2026-07-01T10:00:00.000Z' };

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

// routes: { 'GET /api/...': (options) => response(...) }. Unknown calls fail the test loudly
function mockApi(user, routes = {}) {
  const fetch = vi.fn(async (path, options = {}) => {
    const handler = routes[`${options.method ?? 'GET'} ${path}`];
    if (handler) return handler(options);
    if (path === '/api/auth/me') return response({ user });
    if (path === '/api/students/64-10001') return response({ student, term: null });
    throw new Error(`Unexpected request: ${options.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const mount = (path) => render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Req 118
describe('semester GPAs on the student details page', () => {
  it('records the second probation semester and reports the warning', async () => {
    let items = [winter];
    const fetch = mockApi(admin, {
      'GET /api/semester-gpas/students/64-10001': () => response({ student, items }),
      'PUT /api/semester-gpas/students/64-10001': () => {
        items = [winter, spring];
        return response({ student: { ...student, gpa: 3.9, academicStanding: 'Probation' }, semesterGpa: spring, warningSent: true });
      },
    });
    mount('/students/64-10001');
    const panel = (await screen.findByRole('heading', { name: 'Semester GPAs' })).closest('section');
    expect(within(panel).getByText('Winter 2025/2026')).toBeInTheDocument();

    fireEvent.change(within(panel).getByLabelText('Academic year'), { target: { value: '2025/2026' } });
    fireEvent.change(within(panel).getByLabelText('Semester'), { target: { value: 'Spring' } });
    fireEvent.change(within(panel).getByLabelText('Cumulative GPA'), { target: { value: '3.9' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Save semester GPA' }));

    expect(await screen.findByText('Spring 2025/2026 was saved with a cumulative GPA of 3.90. Sara Ali was emailed a warning for a second consecutive probation semester.')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/semester-gpas/students/64-10001', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ academicYear: '2025/2026', season: 'Spring', gpa: 3.9 }),
    }));
    expect(await screen.findByText('Spring 2025/2026')).toBeInTheDocument();
    const standing = screen.getByText('Academic standing').closest('.detail-item');
    expect(within(standing).getByText('Probation')).toBeInTheDocument();
  });

  it('says when the warning email could not be sent and how to retry', async () => {
    mockApi(admin, {
      'GET /api/semester-gpas/students/64-10001': () => response({ student, items: [winter] }),
      'PUT /api/semester-gpas/students/64-10001': () => response({
        student: { ...student, gpa: 3.9, academicStanding: 'Probation' }, semesterGpa: { ...spring, probationWarningSentAt: null }, warningSent: false, warningFailed: true,
      }),
    });
    mount('/students/64-10001');
    const panel = (await screen.findByRole('heading', { name: 'Semester GPAs' })).closest('section');
    fireEvent.change(within(panel).getByLabelText('Academic year'), { target: { value: '2025/2026' } });
    fireEvent.change(within(panel).getByLabelText('Semester'), { target: { value: 'Spring' } });
    fireEvent.change(within(panel).getByLabelText('Cumulative GPA'), { target: { value: '3.9' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Save semester GPA' }));
    expect(await screen.findByText('Spring 2025/2026 was saved with a cumulative GPA of 3.90. The probation warning email to Sara Ali could not be sent. Save this semester again to retry.')).toBeInTheDocument();
  });

  it('shows the server\'s reasons and keeps the input', async () => {
    mockApi(admin, {
      'GET /api/semester-gpas/students/64-10001': () => response({ student, items: [] }),
      'PUT /api/semester-gpas/students/64-10001': () => response({ message: 'Invalid request', errors: ['GPA must be between 0.7 and 5.0'] }, 400),
    });
    mount('/students/64-10001');
    expect(await screen.findByText('No semester GPAs yet')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Academic year'), { target: { value: '2025/2026' } });
    fireEvent.change(screen.getByLabelText('Cumulative GPA'), { target: { value: '6' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save semester GPA' }));
    expect(await screen.findByText('GPA must be between 0.7 and 5.0')).toBeInTheDocument();
    expect(screen.getByLabelText('Academic year')).toHaveValue('2025/2026');
  });

  it('a broken response only affects the panel, not the rest of the page', async () => {
    mockApi(admin, { 'GET /api/semester-gpas/students/64-10001': () => response({ student }) });
    mount('/students/64-10001');
    expect(await screen.findByText('The server returned an invalid response.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Sara Ali' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Deactivate account' })).toBeInTheDocument();
  });

  it('is only shown to Administrators', async () => {
    mockApi(coordinator, {
      'GET /api/scheduling-preferences/students/64-10001': () => response({ student, term: null, preferences: {
        id: null, updatedAt: null, preferredDays: [], avoidedDays: [], daysOff: [], preferredTimes: [], avoidedTimes: [],
        preferredGroups: [], priorityOrder: [], note: '',
      } }),
    });
    mount('/students/64-10001');
    expect(await screen.findByRole('heading', { name: 'Sara Ali' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Semester GPAs' })).not.toBeInTheDocument();
  });
});
