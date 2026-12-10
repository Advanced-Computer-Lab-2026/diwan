import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';
import { getNavigation } from '../config/navigation.js';
import { canRequestMajorChange } from '../services/access.js';
import { BELL_REQUEST, pageCalls } from './shell-requests.js';

const normalStudent = {
  _id: 'student-id', role: 'student', studentType: 'Normal', studentId: '67-10112',
  fullName: 'Ali Mahmoud', email: 'ali.mahmoud@student.guc.edu.eg',
};
const coordinator = { _id: 'coordinator-id', role: 'coordinator', fullName: 'Mona Saleh', email: 'mona.saleh@guc.edu.eg' };
const advisor = { _id: 'advisor-id', role: 'advisor', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg' };

const row = (id, code, creditHours, semester) => ({ id, code, name: `${code} name`, creditHours, semester });
const comparison = (fromMajor, toMajor) => ({
  fromMajor,
  toMajor,
  kept: [row('math', 'MATH 101', 6, 1)],
  lost: [],
  added: [row(`${toMajor}-501`, `${toMajor === 'CS' ? 'CSEN' : 'DMET'} 501`, 6, 5)],
  dropped: fromMajor ? [row('csen-501', 'CSEN 501', 4, 5)] : [],
  keptHours: 6,
  lostHours: 0,
  remainingHours: { current: fromMajor ? 4 : null, target: 6 },
});
const options = (overrides = {}) => ({
  student: { studentId: '67-10112', fullName: 'Ali Mahmoud', studentType: 'Normal', major: 'CS', currentSemester: 3 },
  lastSwitchSemester: 6,
  hasScheduleThisTerm: false,
  targets: [{ major: 'DMET', blocker: null, comparison: comparison('CS', 'DMET') }],
  ...overrides,
});
const pendingRequest = {
  id: 'request-1', status: 'Pending', fromMajor: 'CS', toMajor: 'DMET', reason: 'I enjoy media engineering more.',
  responseNote: '', decidedBy: null, decidedAt: null, createdAt: '2026-12-01T10:00:00.000Z',
  student: { studentId: '67-10112', fullName: 'Ali Mahmoud', email: 'ali.mahmoud@student.guc.edu.eg', studentType: 'Normal', major: 'CS', currentSemester: 3 },
};

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

// routes: { 'GET /api/...': (options) => response(...) }. Unknown calls fail the test loudly
function mockApi(user, routes = {}) {
  const fetch = vi.fn(async (path, init = {}) => {
    const handler = routes[`${init.method ?? 'GET'} ${path}`];
    if (handler) return handler(init);
    if (path === '/api/auth/me') return response({ user });
    if (path === BELL_REQUEST) return response({ count: 0 });
    throw new Error(`Unexpected request: ${init.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const mount = (path) => render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
const callsTo = (fetch, method, path) => pageCalls(fetch).filter(([url, init = {}]) => url === path && (init.method ?? 'GET') === method);
const confirmIn = (name) => fireEvent.click(screen.getAllByRole('button', { name }).at(-1));

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Sprint 3 major switching: the student's page
describe('changing major as a student', () => {
  it('shows what the student keeps and needs, and sends a request after confirmation', async () => {
    let items = [];
    const fetch = mockApi(normalStudent, {
      'GET /api/major-change-requests/me': () => response({ options: options(), items }),
      'POST /api/major-change-requests/me': () => {
        items = [pendingRequest];
        return response({ request: pendingRequest }, 201);
      },
    });
    mount('/my-major-change-requests');
    expect(await screen.findByRole('heading', { name: 'Switch to DMET' })).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'New courses needed in DMET' })).getByText('DMET 501')).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'CS courses you would no longer need' })).getByText('CSEN 501')).toBeInTheDocument();
    expect(screen.getByText(/you become an advising student with the transfer reason/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Why do you want DMET?'), { target: { value: 'I enjoy media engineering more.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByRole('heading', { name: 'Ask to switch to DMET?' })).toBeInTheDocument();
    confirmIn('Send request');

    expect(await screen.findByText(/Your request was sent/)).toBeInTheDocument();
    const [[, init]] = callsTo(fetch, 'POST', '/api/major-change-requests/me');
    expect(JSON.parse(init.body)).toEqual({ toMajor: 'DMET', reason: 'I enjoy media engineering more.' });
    expect(await screen.findByText(/You have a pending request: CS to DMET/)).toBeInTheDocument();
  });

  it('asks for a longer reason before sending anything', async () => {
    const fetch = mockApi(normalStudent, { 'GET /api/major-change-requests/me': () => response({ options: options(), items: [] }) });
    mount('/my-major-change-requests');
    fireEvent.change(await screen.findByLabelText('Why do you want DMET?'), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('at least 10 characters');
    expect(callsTo(fetch, 'POST', '/api/major-change-requests/me')).toHaveLength(0);
  });

  it('explains why a late switch is not possible and hides the form', async () => {
    const blocker = 'Switching majors is only possible up to semester 6. You are in semester 7.';
    mockApi(normalStudent, {
      'GET /api/major-change-requests/me': () => response({
        options: options({ targets: [{ major: 'DMET', blocker, comparison: comparison('CS', 'DMET') }] }),
        items: [],
      }),
    });
    mount('/my-major-change-requests');
    expect(await screen.findByRole('alert')).toHaveTextContent(blocker);
    expect(screen.queryByRole('button', { name: 'Send request' })).not.toBeInTheDocument();
  });

  it('warns that approval waits when the student already has a schedule this term', async () => {
    mockApi(normalStudent, { 'GET /api/major-change-requests/me': () => response({ options: options({ hasScheduleThisTerm: true }), items: [] }) });
    mount('/my-major-change-requests');
    expect(await screen.findByText(/only approve the change after the term ends/)).toBeInTheDocument();
  });

  it('lets an undeclared student choose which major to declare', async () => {
    const fetch = mockApi({ ...normalStudent, studentType: 'Advising' }, {
      'GET /api/major-change-requests/me': () => response({
        options: options({
          student: { ...options().student, studentType: 'Advising', major: null },
          targets: [
            { major: 'CS', blocker: null, comparison: comparison(null, 'CS') },
            { major: 'DMET', blocker: null, comparison: comparison(null, 'DMET') },
          ],
        }),
        items: [],
      }),
      'POST /api/major-change-requests/me': () => response({ request: { ...pendingRequest, fromMajor: null } }, 201),
    });
    mount('/my-major-change-requests');
    expect(await screen.findByRole('heading', { name: 'Declare a major' })).toBeInTheDocument();
    expect(screen.getByText('Undeclared')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'New courses needed in CS' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Major to compare'), { target: { value: 'DMET' } });
    expect(screen.getByRole('table', { name: 'New courses needed in DMET' })).toBeInTheDocument();
    expect(screen.queryByText(/transfer reason/)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Why do you want DMET?'), { target: { value: 'I want to specialise in media.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByRole('heading', { name: 'Ask to declare DMET?' })).toBeInTheDocument();
    confirmIn('Send request');
    expect(await screen.findByText(/Your request was sent/)).toBeInTheDocument();
    const [[, init]] = callsTo(fetch, 'POST', '/api/major-change-requests/me');
    expect(JSON.parse(init.body).toMajor).toBe('DMET');
  });

  it('withdraws a pending request after confirmation', async () => {
    let items = [pendingRequest];
    const fetch = mockApi(normalStudent, {
      'GET /api/major-change-requests/me': () => response({ options: options(), items }),
      'PATCH /api/major-change-requests/me/request-1/withdraw': () => {
        items = [{ ...pendingRequest, status: 'Withdrawn' }];
        return response({ request: items[0] });
      },
    });
    mount('/my-major-change-requests');
    expect(await screen.findByText(/You have a pending request: CS to DMET/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send request' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw request' }));
    expect(await screen.findByRole('heading', { name: 'Withdraw this request?' })).toBeInTheDocument();
    confirmIn('Withdraw request');
    expect(await screen.findByText(/Your request was withdrawn/)).toBeInTheDocument();
    expect(callsTo(fetch, 'PATCH', '/api/major-change-requests/me/request-1/withdraw')).toHaveLength(1);
    expect(await screen.findByRole('heading', { name: 'Switch to DMET' })).toBeInTheDocument();
  });
});

// Sprint 3 major switching: the Coordinator's pages
describe('deciding major changes as a coordinator', () => {
  it('lists requests with their change and status', async () => {
    mockApi(coordinator, { 'GET /api/major-change-requests?page=1': () => response({ items: [pendingRequest], total: 1, page: 1, pageSize: 25 }) });
    mount('/major-change-requests');
    const table = await screen.findByRole('table', { name: 'Major-change requests' });
    expect(within(table).getByText('Ali Mahmoud')).toBeInTheDocument();
    expect(within(table).getByText('CS to DMET')).toBeInTheDocument();
    expect(within(table).getByText('Pending')).toBeInTheDocument();
  });

  it('approves a request after showing what changes for the student', async () => {
    let request = pendingRequest;
    const fetch = mockApi(coordinator, {
      'GET /api/major-change-requests/request-1': () => response({ request, comparison: comparison('CS', 'DMET'), approvalBlocker: null }),
      'PATCH /api/major-change-requests/request-1/decision': () => {
        request = { ...pendingRequest, status: 'Approved', decidedBy: 'Mona Saleh' };
        return response({ request });
      },
    });
    mount('/major-change-requests/request-1');
    expect(await screen.findByRole('heading', { name: 'From CS to DMET' })).toBeInTheDocument();
    expect(screen.getByText('I enjoy media engineering more.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Approve request' }));
    expect(await screen.findByRole('heading', { name: 'Approve this major change?' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Response note (optional)'), { target: { value: 'Welcome to DMET.' } });
    confirmIn('Approve request');
    expect(await screen.findByText(/The request was approved\. The student's major becomes DMET/)).toBeInTheDocument();
    const [[, init]] = callsTo(fetch, 'PATCH', '/api/major-change-requests/request-1/decision');
    expect(JSON.parse(init.body)).toEqual({ decision: 'Approved', responseNote: 'Welcome to DMET.' });
  });

  it('blocks approval while the student has a schedule this term, but still allows a rejection', async () => {
    const blocker = 'The student already has a schedule this term. Approve the change after the term ends.';
    mockApi(coordinator, {
      'GET /api/major-change-requests/request-1': () => response({ request: pendingRequest, comparison: comparison('CS', 'DMET'), approvalBlocker: blocker }),
    });
    mount('/major-change-requests/request-1');
    expect(await screen.findByText(`This request cannot be approved yet: ${blocker}`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve request' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reject request' })).toBeEnabled();
  });

  it('shows the server message when a decision fails', async () => {
    mockApi(coordinator, {
      'GET /api/major-change-requests/request-1': () => response({ request: pendingRequest, comparison: comparison('CS', 'DMET'), approvalBlocker: null }),
      'PATCH /api/major-change-requests/request-1/decision': () => response({ message: 'This request is no longer pending' }, 409),
    });
    mount('/major-change-requests/request-1');
    fireEvent.click(await screen.findByRole('button', { name: 'Reject request' }));
    confirmIn('Reject request');
    expect(await screen.findByText('This request is no longer pending')).toBeInTheDocument();
  });
});

describe('major-change access', () => {
  it('shows the pages only to the right roles', () => {
    for (const role of ['normal-student', 'advising-student']) {
      expect(canRequestMajorChange({ role })).toBe(true);
      expect(getNavigation({ role, studentId: '67-10112' }).some((item) => item.to === '/my-major-change-requests')).toBe(true);
      expect(getNavigation({ role, studentId: '67-10112' }).some((item) => item.to === '/major-change-requests')).toBe(false);
    }
    for (const role of ['advisor', 'coordinator', 'administrator']) {
      expect(canRequestMajorChange({ role })).toBe(false);
      expect(getNavigation({ role }).some((item) => item.to === '/my-major-change-requests')).toBe(false);
    }
    expect(getNavigation({ role: 'coordinator' }).some((item) => item.to === '/major-change-requests')).toBe(true);
    expect(getNavigation({ role: 'advisor' }).some((item) => item.to === '/major-change-requests')).toBe(false);
  });

  it('denies staff the student page and students the coordinator list without calling the API', async () => {
    const fetch = mockApi(advisor);
    const { unmount } = mount('/my-major-change-requests');
    expect(await screen.findByRole('heading', { name: 'This page is not available to your role.' })).toBeInTheDocument();
    unmount();
    mockApi(normalStudent);
    mount('/major-change-requests');
    expect(await screen.findByRole('heading', { name: 'This page is not available to your role.' })).toBeInTheDocument();
    expect(pageCalls(fetch).some(([path]) => path.startsWith('/api/major-change-requests'))).toBe(false);
  });
});
