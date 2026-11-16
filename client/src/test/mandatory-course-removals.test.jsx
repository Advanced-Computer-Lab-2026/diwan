import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const coordinator = { _id: 'coordinator-id', role: 'coordinator', fullName: 'Tarek Hosny', email: 'tarek.hosny@guc.edu.eg' };
const advisor = { _id: 'advisor-id', role: 'advisor', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', inAdvisingSystem: true };
const pending = {
  id: 'removal-1', status: 'Pending', reason: 'First-makeup eligibility', note: 'Eligible for a makeup.', responseNote: '', decidedBy: null, decidedAt: null,
  student: { studentId: '61-1234', fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg' },
  course: { id: 'course-1', code: 'CSEN 401', name: 'Computer Programming Lab', creditHours: 4 },
  requestedBy: { id: 'advisor-id', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg' },
  createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z',
};
const page = (items) => ({ items, total: items.length, page: 1, pageSize: 25, filterOptions: { advisors: [{ id: 'advisor-id', fullName: 'Rania Fouad' }] } });

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

function mockApi(user, routes = {}) {
  const fetch = vi.fn(async (path, options = {}) => {
    const handler = routes[`${options.method ?? 'GET'} ${path}`];
    if (handler) return handler(options);
    if (path === '/api/auth/me') return response({ user });
    if (path === '/api/notifications') return response({ notifications: [] });
    throw new Error(`Unexpected request: ${options.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const mount = (path) => render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Req 64-69
describe('mandatory-course removals', () => {
  it('lists requests with their status', async () => {
    mockApi(coordinator, { 'GET /api/mandatory-course-removals?page=1': () => response(page([pending])) });
    mount('/mandatory-course-removals');
    expect(await screen.findByText('Sara Ali')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('Pending')).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'Rania Fouad' })).toBeInTheDocument();
  });

  it('sends the search and filters to the server', async () => {
    const fetch = mockApi(coordinator, {
      'GET /api/mandatory-course-removals?q=64&status=Rejected&page=1': () => response(page([])),
      'GET /api/mandatory-course-removals?q=64&page=1': () => response(page([])),
      'GET /api/mandatory-course-removals?page=1': () => response(page([])),
    });
    mount('/mandatory-course-removals?q=64');
    expect(await screen.findByText('No requests match these filters')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Rejected' } });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/mandatory-course-removals?q=64&status=Rejected&page=1', expect.anything()));
  });

  it('denies advisors the list', async () => {
    mockApi(advisor);
    mount('/mandatory-course-removals');
    expect(await screen.findByRole('heading', { name: 'This page is not available to your role.' })).toBeInTheDocument();
  });

  it('needs a response note before approving', async () => {
    const fetch = mockApi(coordinator, {
      'GET /api/mandatory-course-removals/removal-1': () => response({ removal: pending }),
      'PATCH /api/mandatory-course-removals/removal-1/decision': () => response({ removal: { ...pending, status: 'Approved' } }),
    });
    mount('/mandatory-course-removals/removal-1');
    fireEvent.click(await screen.findByRole('button', { name: 'Approve request' }));
    const confirm = screen.getAllByRole('button', { name: 'Approve request', hidden: true }).at(-1);
    fireEvent.click(confirm);
    expect(await screen.findByText('Enter a response note.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Response note'), { target: { value: 'Checked.' } });
    fireEvent.click(confirm);
    expect(await screen.findByText(/The request was approved/)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/mandatory-course-removals/removal-1/decision', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ decision: 'Approved', responseNote: 'Checked.' }) }));
  });

  it('hides the decision buttons once decided', async () => {
    mockApi(coordinator, { 'GET /api/mandatory-course-removals/removal-1': () => response({ removal: { ...pending, status: 'Rejected', responseNote: 'No.' } }) });
    mount('/mandatory-course-removals/removal-1');
    expect(await screen.findByText('No.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve request' })).not.toBeInTheDocument();
  });

  it('lets an advisor request a removal from the mandatory list', async () => {
    const candidate = { course: pending.course, reason: 'failed', grade: '5.0', academicYear: '2024/2025', season: 'Spring', plannedSemester: 4 };
    const fetch = mockApi(advisor, {
      'GET /api/mandatory-courses/students/61-1234': () => response({ student: { id: 's', studentId: '61-1234', fullName: 'Sara Ali' }, courses: [candidate], approvedRemovals: [] }),
      'POST /api/mandatory-course-removals': () => response({ removal: pending }, 201),
    });
    mount('/mandatory-courses/61-1234');
    fireEvent.click(await screen.findByRole('button', { name: 'Request removal of CSEN 401' }));
    fireEvent.change(screen.getByLabelText('Explanation'), { target: { value: 'Eligible for a makeup.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Request removal', hidden: true }));
    expect(await screen.findByText(/The removal request for CSEN 401 was sent/)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/mandatory-course-removals', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ studentId: '61-1234', courseId: 'course-1', reason: 'First-makeup eligibility', note: 'Eligible for a makeup.' }),
    }));
  });
});
