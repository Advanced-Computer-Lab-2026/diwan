import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const advisor = { _id: 'advisor-id', role: 'advisor', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', inAdvisingSystem: true };
const coordinator = { _id: 'coordinator-id', role: 'coordinator', fullName: 'Mona Adel', email: 'mona.adel@guc.edu.eg' };
const view = (status) => ({
  advisingSchedule: {
    student: { studentId: '58-18101', fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg', major: 'CS', currentSemester: 4 },
    term: { id: 'term-1', season: 'Spring', academicYear: '2026/2027', advisingDeadline: '2027-02-01T00:00:00.000Z' },
    schedule: { id: 'schedule-1', status, courseIds: [], updatedAt: '2026-11-01T10:00:00.000Z' },
    mandatoryCourses: [],
    creditHours: { allowed: 34, selected: 8, remaining: 26 },
  },
});
const lifecycle = (status, extra = {}) => ({
  lifecycle: {
    status, issues: [], blockingCount: 0, processBlockers: [], reopenHistory: [],
    canMarkReady: status === 'Draft', canProcess: status === 'Ready for Student Review', canReopen: status === 'Processed', ...extra,
  },
});
const issues = [
  { category: 'Missing slot', message: 'MATH 401 has no tutorial group assigned', blocking: true },
  { category: 'Clash', message: 'CSEN 401 Lecture 1 and CSEN 401 Lab 2 both meet on Sunday at 08:15', blocking: true },
  { category: 'Mandatory course', message: 'MATH 301 is a mandatory course but is not offered this term', blocking: false },
];

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
const BASE = '/api/advising-schedules/58-18101';

// routes: { 'GET /api/...': (options) => response(...) }
function mockApi(routes, user = advisor) {
  const fetch = vi.fn(async (path, options = {}) => {
    const handler = routes[`${options.method ?? 'GET'} ${path}`];
    if (handler) return handler(options);
    if (path === '/api/auth/me') return response({ user });
    if (path === '/api/notifications') return response({ notifications: [] });
    if (path === '/api/scheduling-preferences/students/58-18101') return response({ preferences: { priorityOrder: [], note: '' }, term: null });
    throw new Error(`Unexpected request: ${options.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

// A small server: each action moves the stored status, like the real API
function lifecycleServer(start, extra = {}) {
  const state = { status: start, extra };
  const routes = {
    [`GET ${BASE}`]: () => response(view(state.status)),
    [`GET ${BASE}/lifecycle`]: () => response(lifecycle(state.status, state.extra)),
    [`PATCH ${BASE}/ready`]: () => { state.status = 'Ready for Student Review'; state.extra = {}; return response(lifecycle(state.status)); },
    [`PATCH ${BASE}/process`]: () => { state.status = 'Processed'; return response(lifecycle(state.status)); },
    [`PATCH ${BASE}/reopen`]: (options) => {
      state.status = 'Draft';
      state.extra = { reopenHistory: [{ reason: JSON.parse(options.body).reason, reopenedBy: 'Rania Fouad', reopenedAt: '2026-11-17T10:00:00.000Z' }] };
      return response(lifecycle(state.status, state.extra));
    },
  };
  return { state, routes };
}

const mount = () => render(<MemoryRouter initialEntries={['/students/58-18101/advising-schedule']}><AuthProvider><App /></AuthProvider></MemoryRouter>);
const panel = () => screen.findByRole('region', { name: 'Validation and processing' });
const confirmIn = (name) => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }));

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Req 79
describe('schedule validation', () => {
  it('lists blocking issues and notes, and keeps Mark ready disabled', async () => {
    const { routes } = lifecycleServer('Draft', { issues, blockingCount: 2, canMarkReady: false });
    mockApi(routes);
    mount();
    const region = await panel();
    expect(await within(region).findByRole('heading', { name: '2 blocking issues, 1 note' })).toBeInTheDocument();
    for (const issue of issues) expect(within(region).getByText(issue.message)).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'Mark ready for review' })).toBeDisabled();
    expect(within(region).getByText(/Fix the blocking issues above/)).toBeInTheDocument();
  });

  it('says so when there are no issues', async () => {
    mockApi(lifecycleServer('Draft').routes);
    mount();
    expect(await within(await panel()).findByText(/No validation issues/)).toBeInTheDocument();
  });

  it('checks again on request', async () => {
    const fetch = mockApi(lifecycleServer('Draft', { issues, blockingCount: 2, canMarkReady: false }).routes);
    mount();
    const region = await panel();
    const before = fetch.mock.calls.filter(([path]) => path === `${BASE}/lifecycle`).length;
    fireEvent.click(await within(region).findByRole('button', { name: 'Check again' }));
    await within(region).findByText(issues[0].message);
    expect(fetch.mock.calls.filter(([path]) => path === `${BASE}/lifecycle`).length).toBeGreaterThan(before);
  });
});

// Req 80-82: the whole cycle through the page
describe('schedule lifecycle actions', () => {
  it('marks ready, processes and reopens with a reason', async () => {
    const { state, routes } = lifecycleServer('Draft');
    const fetch = mockApi(routes);
    mount();
    const region = await panel();
    expect(await within(region).findByRole('listitem', { current: 'step' })).toHaveTextContent('Draft');

    fireEvent.click(await within(region).findByRole('button', { name: 'Mark ready for review' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('read only');
    confirmIn('Mark ready for review');
    expect(await screen.findByText(/ready for student review. The student has been notified/)).toBeInTheDocument();
    expect(state.status).toBe('Ready for Student Review');

    fireEvent.click(await screen.findByRole('button', { name: 'Process schedule' }));
    confirmIn('Process schedule');
    expect(await screen.findByText(/The schedule is processed/)).toBeInTheDocument();

    fireEvent.click(await screen.findByRole('button', { name: 'Reopen schedule' }));
    confirmIn('Reopen schedule');
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('Write a reason of at least 5 characters.');
    expect(state.status).toBe('Processed');
    fireEvent.change(screen.getByLabelText('Reason for reopening (required)'), { target: { value: 'The lab group moved to another day' } });
    confirmIn('Reopen schedule');
    expect(await screen.findByText(/reopened and is a draft again/)).toBeInTheDocument();
    expect(await screen.findByRole('table', { name: 'Reopen history' })).toHaveTextContent('The lab group moved to another day');
    const reopen = fetch.mock.calls.find(([path]) => path === `${BASE}/reopen`);
    expect(JSON.parse(reopen[1].body)).toEqual({ reason: 'The lab group moved to another day' });
  });

  it('shows what blocks processing and keeps Process disabled', async () => {
    mockApi(lifecycleServer('Ready for Student Review', {
      canProcess: false,
      processBlockers: ['1 slot-change request still pending', "1 approved extra-hours request still waiting for the student's payment choice"],
    }).routes);
    mount();
    const region = await panel();
    expect(await within(region).findByText(/Processing is blocked until these are resolved/)).toBeInTheDocument();
    expect(within(region).getByText('1 slot-change request still pending')).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'Process schedule' })).toBeDisabled();
  });

  it('shows the server reason inside the dialog when an action is refused', async () => {
    const { routes } = lifecycleServer('Ready for Student Review');
    routes[`PATCH ${BASE}/process`] = () => response({ message: 'The schedule cannot be processed yet: 1 slot-change request still pending', code: 'PROCESS_BLOCKED' }, 409);
    mockApi(routes);
    mount();
    fireEvent.click(await within(await panel()).findByRole('button', { name: 'Process schedule' }));
    confirmIn('Process schedule');
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('1 slot-change request still pending');
  });

  it('works the same for a Coordinator', async () => {
    mockApi(lifecycleServer('Processed').routes, coordinator);
    mount();
    expect(await within(await panel()).findByRole('button', { name: 'Reopen schedule' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Process schedule' })).not.toBeInTheDocument();
  });

  it('is not shown before a draft exists', async () => {
    mockApi({ [`GET ${BASE}`]: () => response({ ...view('Draft'), advisingSchedule: { ...view('Draft').advisingSchedule, schedule: null } }) });
    mount();
    expect(await screen.findByRole('button', { name: 'Create draft schedule' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Validation and processing' })).not.toBeInTheDocument();
  });
});

// Every other state the panel can show
describe('schedule lifecycle states', () => {
  const note = { category: 'Mandatory course', message: 'CPS 402 is a mandatory course but is not offered this term', blocking: false };

  it('lets a draft with only notes be marked ready', async () => {
    mockApi(lifecycleServer('Draft', { issues: [note], blockingCount: 0, canMarkReady: true }).routes);
    mount();
    const region = await panel();
    expect(await within(region).findByRole('heading', { name: 'No blocking issues, 1 note' })).toBeInTheDocument();
    expect(within(region).getByText(note.message)).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'Mark ready for review' })).toBeEnabled();
  });

  it('shows why an empty draft cannot be marked ready', async () => {
    const empty = { category: 'Missing slot', message: 'The draft has no courses yet', blocking: true };
    mockApi(lifecycleServer('Draft', { issues: [empty], blockingCount: 1, canMarkReady: false }).routes);
    mount();
    const region = await panel();
    expect(await within(region).findByText('The draft has no courses yet')).toBeInTheDocument();
    expect(within(region).getByRole('heading', { name: '1 blocking issue' })).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'Mark ready for review' })).toBeDisabled();
  });

  it('explains a ready schedule that picked up blocking issues afterwards', async () => {
    const unpublished = { category: 'Unpublished offering', message: 'ELCT 301 is not published for this term', blocking: true };
    mockApi(lifecycleServer('Ready for Student Review', { issues: [unpublished], blockingCount: 1, canProcess: false }).routes);
    mount();
    const region = await panel();
    expect(await within(region).findByText(/Blocking issues appeared after the schedule was marked ready/)).toBeInTheDocument();
    expect(within(region).getByText(unpublished.message)).toBeInTheDocument();
    expect(within(region).queryByText(/Processing is blocked until these are resolved/)).not.toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'Process schedule' })).toBeDisabled();
  });

  it.each([
    ['Ready for Student Review', 'Process schedule'],
    ['Processed', 'Reopen schedule'],
  ])('marks %s as the current step and offers only its own action', async (status, action) => {
    mockApi(lifecycleServer(status).routes);
    mount();
    const region = await panel();
    expect(await within(region).findByRole('listitem', { current: 'step' })).toHaveTextContent(status);
    expect(within(region).getByRole('button', { name: action })).toBeEnabled();
    for (const other of ['Mark ready for review', 'Process schedule', 'Reopen schedule'].filter((name) => name !== action)) {
      expect(within(region).queryByRole('button', { name: other })).not.toBeInTheDocument();
    }
  });

  it('does not send a reopen without a real reason', async () => {
    const fetch = mockApi(lifecycleServer('Processed').routes);
    mount();
    fireEvent.click(await within(await panel()).findByRole('button', { name: 'Reopen schedule' }));
    fireEvent.change(screen.getByLabelText('Reason for reopening (required)'), { target: { value: '      ' } });
    confirmIn('Reopen schedule');
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('Write a reason of at least 5 characters.');
    expect(fetch.mock.calls.some(([path]) => path === `${BASE}/reopen`)).toBe(false);
  });

  it('reloads the issues when an action is refused because something changed', async () => {
    const { routes } = lifecycleServer('Draft');
    routes[`PATCH ${BASE}/ready`] = () => response({ message: 'Fix the blocking validation issues first', code: 'VALIDATION_ISSUES' }, 409);
    const fetch = mockApi(routes);
    mount();
    fireEvent.click(await within(await panel()).findByRole('button', { name: 'Mark ready for review' }));
    const before = fetch.mock.calls.filter(([path]) => path === `${BASE}/lifecycle`).length;
    confirmIn('Mark ready for review');
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('Fix the blocking validation issues first');
    await vi.waitFor(() => expect(fetch.mock.calls.filter(([path]) => path === `${BASE}/lifecycle`).length).toBeGreaterThan(before));
  });

  it('shows a load error with a way to try again, without hiding the rest of the page', async () => {
    let fail = true;
    const { routes } = lifecycleServer('Draft');
    routes[`GET ${BASE}/lifecycle`] = () => (fail ? response({ message: 'Something went wrong. Please try again.' }, 500) : response(lifecycle('Draft')));
    mockApi(routes);
    mount();
    const region = await panel();
    expect(await within(region).findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.');
    expect(screen.getByRole('heading', { name: 'Mandatory courses' })).toBeInTheDocument();
    fail = false;
    fireEvent.click(within(region).getByRole('button', { name: 'Try again' }));
    expect(await within(region).findByText(/No validation issues/)).toBeInTheDocument();
  });

  it('is hidden while the advising period is closed', async () => {
    const closed = { ...view('Draft'), advisingSchedule: { ...view('Draft').advisingSchedule, term: null } };
    mockApi({ [`GET ${BASE}`]: () => response(closed) });
    mount();
    expect(await screen.findByText(/The advising period is closed/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Validation and processing' })).not.toBeInTheDocument();
  });

  it('is not available to Administrators or students', async () => {
    for (const user of [
      { _id: 'admin-id', role: 'admin', fullName: 'Admin', email: 'admin@guc.edu.eg' },
      { _id: 'student-id', role: 'student', studentType: 'Advising', fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg', studentId: '58-18101' },
    ]) {
      mockApi({}, user);
      const { unmount } = mount();
      expect(await screen.findByRole('heading', { name: 'This page is not available to your role.' })).toBeInTheDocument();
      unmount();
    }
  });
});
