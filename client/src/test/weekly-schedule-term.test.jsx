import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const student = { _id: 'student-id', role: 'student', studentType: 'Advising', studentId: '64-19006', fullName: 'Mona Fathy', email: 'mona.fathy@student.guc.edu.eg' };
const springTermId = 'a'.repeat(24);
const view = (season) => ({
  student: { studentId: '64-19006', fullName: 'Mona Fathy', studentType: 'Advising', major: 'CS', currentSemester: 3 },
  term: { id: springTermId, season, academicYear: '2026/2027' },
  status: 'Ready for Student Review',
  bachelorProject: null,
  canDownload: false,
  courses: [],
  totalCreditHours: 0,
  calendar: [],
  daysOff: [],
});
const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

function mockApi(routes) {
  const fetch = vi.fn(async (path, options = {}) => {
    const handler = routes[`${options.method ?? 'GET'} ${path}`];
    if (handler) return handler(options);
    if (path === '/api/auth/me') return response({ user: student });
    if (path === '/api/notifications') return response({ notifications: [] });
    throw new Error(`Unexpected request: ${options.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const mount = (path) => render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Req 31, 117: a schedule notification opens the term it is about, not only the current one
describe('weekly schedule for a chosen term', () => {
  it('loads the term in the address and names it', async () => {
    const fetch = mockApi({ [`GET /api/schedules/me?termId=${springTermId}`]: () => response(view('Spring')) });
    mount(`/schedule?termId=${springTermId}`);
    expect(await screen.findByText(/for Spring 2026\/2027, with your registered courses/)).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalledWith('/api/schedules/me', expect.anything());
  });

  it('ignores a malformed term and shows the current term', async () => {
    mockApi({ 'GET /api/schedules/me': () => response(view('Winter')) });
    mount('/schedule?termId=not-a-term');
    expect(await screen.findByText(/for the current term, with your registered courses/)).toBeInTheDocument();
  });

  it.each([true, false])('honors slot-change availability (%s) when opened from a term notification', async (canRequestSlotChange) => {
    mockApi({ [`GET /api/schedules/me?termId=${springTermId}`]: () => response({ ...view('Spring'), canRequestSlotChange }) });
    mount(`/schedule?termId=${springTermId}`);
    await screen.findByRole('heading', { name: 'Weekly calendar' });
    const link = screen.queryByRole('link', { name: 'Request a slot change' });
    if (canRequestSlotChange) expect(link).toHaveAttribute('href', '/slot-change-requests');
    else expect(link).not.toBeInTheDocument();
  });

  // Req 49: Download and Print only appear when the server marks the schedule as downloadable
  it('hides download when canDownload is false and shows it when true', async () => {
    mockApi({ [`GET /api/schedules/me?termId=${springTermId}`]: () => response(view('Spring')) });
    const { unmount } = mount(`/schedule?termId=${springTermId}`);
    expect(await screen.findByText(/for Spring 2026\/2027/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Download PDF/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Print/ })).not.toBeInTheDocument();
    unmount();

    mockApi({
      [`GET /api/schedules/me?termId=${springTermId}`]: () => response({
        ...view('Spring'), status: 'Processed', canDownload: true,
      }),
    });
    mount(`/schedule?termId=${springTermId}`);
    expect(await screen.findByRole('button', { name: /Download PDF/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Print/ })).toBeInTheDocument();
  });
});
