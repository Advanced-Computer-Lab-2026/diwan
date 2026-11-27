import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const advisor = { _id: 'advisor-id', role: 'advisor', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', inAdvisingSystem: true };
const course = {
  course: { id: 'course-1', code: 'CSEN 401', name: 'Computer Programming Lab', creditHours: 4 },
  reason: 'failed', grade: '5.0', academicYear: '2024/2025', season: 'Spring', plannedSemester: 4, isOffered: true, isSelected: false,
};
const notOffered = { ...course, course: { id: 'course-2', code: 'MATH 301', name: 'Mathematics III', creditHours: 8 }, isOffered: false };
const view = (schedule, mandatoryCourses = [course, notOffered]) => ({
  advisingSchedule: {
    student: { studentId: '58-18101', fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg', major: 'CS', currentSemester: 7 },
    term: { id: 'term-1', season: 'Spring', academicYear: '2026/2027', advisingDeadline: '2027-02-01T00:00:00.000Z' },
    schedule,
    mandatoryCourses,
    creditHours: { allowed: 28, selected: 0, remaining: 28 },
  },
});
const draft = { id: 'schedule-1', status: 'Draft', courseIds: [], updatedAt: '2026-11-01T10:00:00.000Z' };
const preferences = { preferences: { priorityOrder: [], note: '' }, term: null };

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

function mockApi(routes = {}, user = advisor) {
  const fetch = vi.fn(async (path, options = {}) => {
    const handler = routes[`${options.method ?? 'GET'} ${path}`];
    if (handler) return handler(options);
    if (path === '/api/auth/me') return response({ user });
    if (path === '/api/notifications') return response({ notifications: [] });
    if (path === '/api/scheduling-preferences/students/58-18101') return response(preferences);
    // Req 79-82: the lifecycle panel loads with every draft
    if (path === '/api/advising-schedules/58-18101/lifecycle') {
      return response({ lifecycle: { status: 'Draft', issues: [], blockingCount: 0, processBlockers: [], canMarkReady: false, canProcess: false, canReopen: false, reopenHistory: [] } });
    }
    throw new Error(`Unexpected request: ${options.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const mount = () => render(<MemoryRouter initialEntries={['/students/58-18101/advising-schedule']}><AuthProvider><App /></AuthProvider></MemoryRouter>);

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Req 62-63
describe('advising schedule', () => {
  it('creates a draft without any preferences', async () => {
    let created = false;
    const fetch = mockApi({
      'GET /api/advising-schedules/58-18101': () => response(view(created ? draft : null)),
      'POST /api/advising-schedules': () => { created = true; return response(view(draft), 201); },
    });
    mount();
    expect(await screen.findByText('This student has not submitted preferences. A schedule can still be created.')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Create draft schedule' }));
    expect(await screen.findByText(/The draft schedule was created/)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/advising-schedules', expect.objectContaining({ method: 'POST', body: JSON.stringify({ studentId: '58-18101' }) }));
    expect(await screen.findByRole('checkbox', { name: 'Include CSEN 401' })).toBeEnabled();
  });

  it('saves only offered mandatory courses', async () => {
    const fetch = mockApi({
      'GET /api/advising-schedules/58-18101': () => response(view(draft)),
      'PATCH /api/advising-schedules/58-18101/mandatory-courses': () => response(view(draft)),
    });
    mount();
    expect(await screen.findByRole('checkbox', { name: 'Include MATH 301' })).toBeDisabled();
    const save = screen.getByRole('button', { name: 'Save mandatory courses' });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include CSEN 401' }));
    fireEvent.click(save);
    expect(await screen.findByText(/The mandatory courses were saved/)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/advising-schedules/58-18101/mandatory-courses', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ courseIds: ['course-1'] }) }));
  });

  // Req 79: the validation panel checks the draft again after every save
  it('reloads the validation issues after the draft is saved', async () => {
    let saved = draft;
    const fetch = mockApi({
      'GET /api/advising-schedules/58-18101': () => response(view(saved)),
      'PATCH /api/advising-schedules/58-18101/mandatory-courses': () => {
        saved = { ...draft, courseIds: ['course-1'], updatedAt: '2026-11-01T10:05:00.000Z' };
        return response(view(saved));
      },
    });
    const lifecycleCalls = () => fetch.mock.calls.filter(([path]) => path === '/api/advising-schedules/58-18101/lifecycle').length;
    mount();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Include CSEN 401' }));
    await waitFor(() => expect(lifecycleCalls()).toBe(1));
    fireEvent.click(screen.getByRole('button', { name: 'Save mandatory courses' }));
    expect(await screen.findByText(/The mandatory courses were saved/)).toBeInTheDocument();
    await waitFor(() => expect(lifecycleCalls()).toBe(2));
  });

  it('shows the server message when a save is refused and keeps the selection', async () => {
    mockApi({
      'GET /api/advising-schedules/58-18101': () => response(view(draft)),
      'PATCH /api/advising-schedules/58-18101/mandatory-courses': () => response({ message: 'The selected courses need 30 credit hours but the student is allowed 28' }, 409),
    });
    mount();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Include CSEN 401' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save mandatory courses' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('need 30 credit hours');
    expect(screen.getByRole('checkbox', { name: 'Include CSEN 401' })).toBeChecked();
  });

  it('links step 2 to the eligible courses of the draft term, returning to the draft', async () => {
    mockApi({ 'GET /api/advising-schedules/58-18101': () => response(view(draft)) });
    mount();
    const link = await screen.findByRole('link', { name: 'Add courses and assign groups' });
    const url = new URL(link.getAttribute('href'), 'https://diwan.test');
    expect(url.pathname).toBe('/eligible-courses/58-18101');
    expect(url.searchParams.get('termId')).toBe('term-1');
    expect(url.searchParams.get('back')).toBe('/students/58-18101/advising-schedule');
    expect(screen.getByText('A course that is not offered this term cannot be included.')).toBeInTheDocument();
  });

  it('asks for the draft before courses and groups, and hides the mandatory save until then', async () => {
    mockApi({ 'GET /api/advising-schedules/58-18101': () => response(view(null)) });
    mount();
    expect(await screen.findByText('There is no draft for this term yet. Create it to start choosing courses.')).toBeInTheDocument();
    expect(screen.getByText('Create the draft first.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Add courses and assign groups' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save mandatory courses' })).not.toBeInTheDocument();
  });

  it('shows an empty state with no mandatory courses', async () => {
    mockApi({ 'GET /api/advising-schedules/58-18101': () => response(view(draft, [])) });
    mount();
    expect(await screen.findByText('No mandatory courses yet')).toBeInTheDocument();
  });

  it('explains when another advisor is assigned', async () => {
    mockApi({ 'GET /api/advising-schedules/58-18101': () => response({ message: 'This student is assigned to another advisor' }, 403) });
    mount();
    expect(await screen.findByText('This student is assigned to another advisor')).toBeInTheDocument();
  });

  it('denies students the page', async () => {
    mockApi({}, { ...advisor, role: 'student', studentType: 'Normal', studentId: '61-9999' });
    mount();
    expect(await screen.findByRole('heading', { name: 'This page is not available to your role.' })).toBeInTheDocument();
  });
});
