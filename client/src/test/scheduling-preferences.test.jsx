import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const student = { _id: 's1', role: 'student', studentType: 'Advising', studentId: '64-12345', fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg' };
const empty = {
  preferredDays: [], avoidedDays: [], daysOff: [], preferredTimes: [], avoidedTimes: [],
  preferredGroups: [], priorityOrder: [], note: '', updatedAt: null,
};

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

const mount = () => render(<MemoryRouter initialEntries={['/scheduling-preferences']}><AuthProvider><App /></AuthProvider></MemoryRouter>);

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Sprint 1 feedback: preference times use the standard GUC slots, with a Custom option
describe('scheduling preference times', () => {
  it('saves a chosen slot and a custom range as plain start and end times', async () => {
    const fetch = mockApi({
      'GET /api/scheduling-preferences/me': () => response({ preferences: empty, canEdit: true, term: { season: 'Winter', academicYear: '2026/2027' } }),
      'PUT /api/scheduling-preferences/me': (options) => response({ preferences: { ...empty, ...JSON.parse(options.body) } }),
    });
    mount();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Add time slot' }))[0]);
    fireEvent.change(screen.getByLabelText('Preferred times 1'), { target: { value: '2' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add time slot' })[1]);
    fireEvent.change(screen.getByLabelText('Avoided times 1'), { target: { value: 'custom' } });
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '17:30' } });
    fireEvent.change(screen.getByLabelText('End time'), { target: { value: '19:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }));

    expect(await screen.findByText('Scheduling preferences saved.')).toBeInTheDocument();
    const [, options] = fetch.mock.calls.find(([, request]) => request?.method === 'PUT');
    const body = JSON.parse(options.body);
    expect(body.preferredTimes).toEqual([{ start: '10:00', end: '11:30' }]);
    expect(body.avoidedTimes).toEqual([{ start: '17:30', end: '19:00' }]);
  });
});

// Sprint 1 feedback: preferences show up while staff view a student's schedule
describe('scheduling preferences beside a schedule', () => {
  const advisor = { _id: 'a1', role: 'advisor', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg' };
  const view = {
    student: { studentId: '64-12345', fullName: 'Sara Ali', studentType: 'Advising', major: 'CS', currentSemester: 5 },
    term: { id: 'term-1', season: 'Winter', academicYear: '2026/2027' },
    status: 'Processed', canDownload: false, bachelorProject: null, daysOff: [], totalCreditHours: 0, courses: [], calendar: [],
  };

  it('loads the preferences for the term of the schedule on screen', async () => {
    const preferences = { ...empty, preferredTimes: [{ start: '10:00', end: '11:30' }], priorityOrder: ['preferredTimes'], updatedAt: '2026-11-01T10:00:00.000Z' };
    const routes = {
      'GET /api/schedules/students/64-12345': () => response(view),
      'GET /api/scheduling-preferences/students/64-12345?termId=term-1': () => response({ preferences, term: view.term }),
    };
    const fetch = vi.fn(async (path, options = {}) => {
      const handler = routes[`${options.method ?? 'GET'} ${path}`];
      if (handler) return handler(options);
      if (path === '/api/auth/me') return response({ user: advisor });
      if (path === '/api/notifications') return response({ notifications: [] });
      throw new Error(`Unexpected request: ${options.method ?? 'GET'} ${path}`);
    });
    vi.stubGlobal('fetch', fetch);
    render(<MemoryRouter initialEntries={['/students/64-12345/schedule']}><AuthProvider><App /></AuthProvider></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'Scheduling preferences' })).toBeInTheDocument();
    expect(await screen.findByText('Slot 2 (10:00–11:30)')).toBeInTheDocument();
  });
});
