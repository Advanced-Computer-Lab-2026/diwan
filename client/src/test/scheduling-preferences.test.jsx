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

describe('scheduling preference notes', () => {
  it('counts the loaded note and subsequent edits against the input limit', async () => {
    mockApi({
      'GET /api/scheduling-preferences/me': () => response({ preferences: { ...empty, note: 'Monday' }, canEdit: true, term: null }),
    });
    mount();
    const note = await screen.findByDisplayValue('Monday');
    expect(note).toHaveAccessibleName('Note');
    expect(note).toHaveAttribute('maxlength', '500');
    expect(note).toHaveAccessibleDescription('6 / 500 characters');
    fireEvent.change(note, { target: { value: 'A'.repeat(500) } });
    expect(note).toHaveAccessibleDescription('500 / 500 characters');
    fireEvent.change(note, { target: { value: '' } });
    expect(note).toHaveAccessibleDescription('0 / 500 characters');
  });

  it('keeps a saved note readable when the advising period is closed', async () => {
    mockApi({
      'GET /api/scheduling-preferences/me': () => response({ preferences: { ...empty, note: 'Monday' }, canEdit: false, term: null }),
    });
    mount();
    const note = await screen.findByDisplayValue('Monday');
    expect(note).toBeDisabled();
    expect(note).toHaveValue('Monday');
    expect(note).toHaveAccessibleDescription('6 / 500 characters');
  });
});

// Sprint 1 feedback: preference times use the standard GUC slots, with a Custom option
describe('scheduling preference times', () => {
  it('reorders preferences by drag or arrow and saves the displayed order', async () => {
    const preferences = { ...empty, preferredDays: ['Saturday'], avoidedDays: ['Sunday'], daysOff: ['Monday'], priorityOrder: ['preferredDays', 'avoidedDays', 'daysOff'] };
    const fetch = mockApi({
      'GET /api/scheduling-preferences/me': () => response({ preferences, canEdit: true, term: null }),
      'PUT /api/scheduling-preferences/me': (options) => response({ preferences: { ...empty, ...JSON.parse(options.body) } }),
    });
    mount();
    const first = (await screen.findByRole('button', { name: 'Move Preferred days down' })).closest('li');
    const last = screen.getByRole('button', { name: 'Move Days off up' }).closest('li');
    const dataTransfer = { setData: vi.fn() };
    fireEvent.dragStart(first.querySelector('[draggable="true"]'), { dataTransfer });
    fireEvent.dragOver(last, { dataTransfer });
    fireEvent.drop(last, { dataTransfer });
    expect(last).toHaveTextContent('2. Days off');
    expect(first).toHaveTextContent('3. Preferred days');
    fireEvent.click(screen.getByRole('button', { name: 'Move Preferred days up' }));
    expect(first).toHaveTextContent('2. Preferred days');
    fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }));
    await screen.findByText('Scheduling preferences saved.');
    const [, options] = fetch.mock.calls.find(([, request]) => request?.method === 'PUT');
    expect(JSON.parse(options.body).priorityOrder).toEqual(['avoidedDays', 'preferredDays', 'daysOff']);
  });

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
