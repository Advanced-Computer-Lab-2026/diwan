import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const student = { _id: 'student-id', role: 'student', studentType: 'Advising', studentId: '64-14421', fullName: 'Laila Ibrahim', email: 'laila.ibrahim@student.guc.edu.eg' };
const coordinator = { _id: 'coordinator-id', role: 'coordinator', fullName: 'Test Coordinator', email: 'coordinator@guc.edu.eg' };
const view = {
  student: { studentId: '64-14421', fullName: 'Laila Ibrahim', studentType: 'Advising', major: 'CS', currentSemester: 6 },
  term: { id: 'term-1', season: 'Winter', academicYear: '2026/2027' },
  status: 'Processed',
  bachelorProject: null,
  canDownload: true,
  courses: [{
    code: 'CSEN 501', name: 'Databases', creditHours: 4,
    groups: [{ type: 'Lecture', groupNumber: 1, lectureGroup: null, instructors: ['Dr. Sara Ali'], sessions: [{ day: 'Sunday', startTime: '08:15', endTime: '09:45', room: 'H13' }] }],
  }],
  totalCreditHours: 4,
  calendar: [{ day: 'Sunday', startTime: '08:15', endTime: '09:45', room: 'H13', type: 'Lecture', groupNumber: 1, code: 'CSEN 501', name: 'Databases' }],
  daysOff: ['Saturday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'],
};

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

// routes: { 'GET /api/...': (options) => response(...) }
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
const ownSchedule = { 'GET /api/schedules/me': () => response(view) };

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Req 116
describe('Google Calendar sync', () => {
  it('asks the server for the Google link when the student presses the button', async () => {
    const fetch = mockApi(student, {
      ...ownSchedule,
      'POST /api/calendar/google/connect': () => response({}, 503),
    });
    mount('/schedule');
    fireEvent.click(await screen.findByRole('button', { name: 'Sync to Google Calendar' }));
    expect(fetch).toHaveBeenCalledWith('/api/calendar/google/connect', expect.objectContaining({ method: 'POST' }));
  });

  it('shows the server message when the sync cannot start', async () => {
    mockApi(student, {
      ...ownSchedule,
      'POST /api/calendar/google/connect': () => response({ message: 'Calendar sync is not set up on this server yet' }, 503),
    });
    mount('/schedule');
    fireEvent.click(await screen.findByRole('button', { name: 'Sync to Google Calendar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Calendar sync is not set up on this server yet');
    expect(screen.getByRole('button', { name: 'Sync to Google Calendar' })).toBeEnabled();
  });

  it('shows the result after Google sends the student back', async () => {
    mockApi(student, ownSchedule);
    mount('/schedule?calendarSync=success&events=4');
    const notice = await screen.findByText(/Your schedule was added to Google Calendar as 4 weekly events\./);
    expect(notice).toHaveAttribute('role', 'status');
  });

  it('keeps the message but clears the result from the address, so a refresh does not repeat it', async () => {
    mockApi(student, ownSchedule);
    const router = createMemoryRouter([{ path: '*', element: <AuthProvider><App /></AuthProvider> }], { initialEntries: ['/schedule?calendarSync=success&events=1'] });
    render(<RouterProvider router={router} />);
    expect(await screen.findByText(/as 1 weekly event\./)).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(screen.getByText(/as 1 weekly event\./)).toBeInTheDocument();
  });

  it('shows a known reason and never text from the address', async () => {
    mockApi(student, ownSchedule);
    mount('/schedule?calendarSync=error&reason=CONNECTION_CANCELLED');
    expect(await screen.findByRole('alert')).toHaveTextContent('Google Calendar was not connected, so nothing was added.');
  });

  it('falls back to a generic message for an unknown reason', async () => {
    mockApi(student, ownSchedule);
    mount('/schedule?calendarSync=error&reason=Your%20account%20is%20suspended&message=Call%20us');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Your schedule could not be added to Google Calendar. Please try again.');
    expect(alert).not.toHaveTextContent('suspended');
  });

  it('is not offered on a staff view of a student schedule', async () => {
    mockApi(coordinator, { 'GET /api/schedules/students/64-14421': () => response(view) });
    mount('/students/64-14421/schedule');
    expect(await screen.findByRole('button', { name: /Download PDF/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sync to Google Calendar' })).not.toBeInTheDocument();
  });
});
