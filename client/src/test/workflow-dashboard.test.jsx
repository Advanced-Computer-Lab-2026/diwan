import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const coordinator = { _id: 'coordinator-id', role: 'coordinator', fullName: 'Tarek Hosny', email: 'tarek@guc.edu.eg' };
const advisor = { _id: 'advisor-id', role: 'advisor', fullName: 'Rania Fouad', email: 'rania@guc.edu.eg' };
const administrator = { _id: 'admin-id', role: 'admin', fullName: 'Mona Admin', email: 'mona@guc.edu.eg' };

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

const dashboard = {
  term: { id: 'term-1', season: 'Spring', academicYear: '2026/2027' },
  items: [
    {
      studentId: '64-10001',
      fullName: 'Sara Advising',
      studentType: 'Advising',
      advisor: { fullName: 'Rania Fouad' },
      workflowStatus: 'Pending Approval',
      blockingStep: 'Coordinator must review the pending request',
      awaiting: [{ type: 'Extra-hours approval', label: 'Pending extra-hours request', status: 'Pending', date: '2026-11-20T10:00:00.000Z' }],
    },
    {
      studentId: '67-10002',
      fullName: 'Omar Normal',
      studentType: 'Normal',
      advisor: null,
      workflowStatus: 'Swap Request Open',
      blockingStep: 'Student must complete or withdraw the swap request',
      awaiting: [{ type: 'Swap', label: 'Open schedule swap', status: 'Open', date: '2026-11-19T10:00:00.000Z' }],
    },
  ],
  groups: {
    studentType: [
      { key: 'Advising', count: 1, studentIds: ['64-10001'] },
      { key: 'Normal', count: 1, studentIds: ['67-10002'] },
    ],
    requestType: [
      { key: 'Extra-hours approval', count: 1, studentIds: ['64-10001'] },
      { key: 'Swap', count: 1, studentIds: ['67-10002'] },
    ],
    advisor: [
      { key: 'Rania Fouad', count: 1, studentIds: ['64-10001'] },
      { key: 'Unassigned', count: 1, studentIds: ['67-10002'] },
    ],
  },
  totals: { students: 2, awaitingRequests: 2 },
  total: 2,
  page: 1,
  pageSize: 25,
};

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

const mount = (path = '/workflow-dashboard') => render(
  <MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>,
);

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

describe('pending work dashboard Req 122', () => {
  it('counts repeated requests and splits the statuses into normal and advising sections', async () => {
    const slotChange = (day) => ({ type: 'Slot change', label: 'Pending slot-change request', status: 'Pending', date: `2026-11-${day}T10:00:00.000Z` });
    const omar = {
      studentId: '64-10234', fullName: 'Omar Hassan', studentType: 'Advising', advisor: { fullName: 'Rania Fouad' },
      workflowStatus: 'Change Request Pending', blockingStep: 'Slot-change decision',
      awaiting: [slotChange(17), slotChange(19), slotChange(20), slotChange(22), dashboard.items[1].awaiting[0]],
    };
    mockApi(coordinator, { 'GET /api/workflow-dashboard?page=1': () => response({ ...dashboard, items: [omar] }) });
    mount();
    expect(await screen.findByText('4 pending slot-change requests, Open schedule swap')).toBeInTheDocument();
    const statusSelect = screen.getByLabelText('Workflow status');
    const sections = statusSelect.querySelectorAll('optgroup');
    expect([...sections].map((group) => group.label)).toEqual(['Normal students', 'Advising students']);
    expect(within(sections[0]).getAllByRole('option').map((option) => option.value)).toContain('Swap Request Open');
    expect(within(sections[1]).getAllByRole('option').map((option) => option.value)).toContain('Reopened');
    expect(within(statusSelect).getAllByRole('option')).toHaveLength(17);
  });

  it('links distinct requests and restores the original term, filters, group and page', async () => {
    const base = dashboard.items[0];
    const url = '/workflow-dashboard?q=Sara&group=advisor&requestType=Slot+change&page=2&termId=term-1';
    const query = new URLSearchParams({ returnTo: url });
    const items = [{ ...base, awaiting: ['first', 'second'].map((id) => ({
      id, type: 'Slot change', label: 'Pending slot-change request', date: '2026-11-20T10:00:00Z',
    })) }];
    mockApi(coordinator, {
      'GET /api/workflow-dashboard?termId=term-1&q=Sara&requestType=Slot+change&page=2': () => response({ ...dashboard, page: 2, total: 26, items }),
      'GET /api/slot-change-requests/second': () => response({ message: 'Request no longer available' }, 404),
    });
    mount(url);
    expect(await screen.findByRole('link', { name: base.fullName })).toHaveAttribute('href', `/students/${base.studentId}?${query}`);
    fireEvent.click(screen.getByText('2 pending slot-change requests'));
    const links = screen.getAllByRole('link', { name: 'Pending slot-change request' });
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['first', 'second'].map((id) => `/slot-change-requests/${id}?${query}`));
    fireEvent.click(links[1]);
    const back = await screen.findByRole('link', { name: 'Back to pending work' });
    expect(back).toHaveAttribute('href', url);
    fireEvent.click(back);
    expect(await screen.findByText('Page 2 of 2')).toBeVisible();
    expect(screen.getByLabelText('Search pending work')).toHaveValue('Sara');
  });

  it('opens on the running term and loads another term the Coordinator picks', async () => {
    const terms = [
      { id: 'term-0', season: 'Winter', academicYear: '2026/2027' },
      { id: 'term-1', season: 'Spring', academicYear: '2026/2027' },
    ];
    const fetch = mockApi(coordinator, {
      'GET /api/workflow-dashboard?page=1': () => response({ ...dashboard, term: terms[0], terms }),
      'GET /api/workflow-dashboard?termId=term-1&page=1': () => response({ ...dashboard, term: terms[1], terms }),
    });
    mount();
    const termSelect = await screen.findByLabelText('Term');
    expect(termSelect).toHaveValue('term-0');
    expect(within(termSelect).getAllByRole('option').map((option) => option.textContent)).toEqual(['Winter 2026/2027', 'Spring 2026/2027']);
    expect(screen.getByRole('status')).toHaveTextContent('Winter 2026/2027:');
    fireEvent.change(termSelect, { target: { value: 'term-1' } });
    expect(await screen.findByText(/Spring 2026\/2027:/)).toBeInTheDocument();
    expect(fetch.mock.calls.some(([path]) => path === '/api/workflow-dashboard?termId=term-1&page=1')).toBe(true);
  });

  it('renders student-type, request-type and advisor groupings with counts and awaiting labels', async () => {
    mockApi(coordinator, {
      'GET /api/workflow-dashboard?page=1': () => response(dashboard),
      'GET /api/workflow-dashboard?requestType=Extra-hours+approval&page=1': () => response(dashboard),
      'GET /api/workflow-dashboard?requestType=Swap&page=1': () => response(dashboard),
    });
    mount();
    expect(await screen.findByRole('heading', { name: 'Pending work' })).toBeInTheDocument();
    await screen.findByText('Sara Advising');
    expect(screen.getByRole('region', { name: 'Advising' })).toBeInTheDocument();
    expect(screen.getAllByText('1 student').length).toBeGreaterThan(0);
    expect(screen.getAllByText('1 with requests awaiting action').length).toBeGreaterThan(0);
    expect(screen.getByText('Pending extra-hours request')).toBeInTheDocument();
    expect(screen.getByText('Open schedule swap')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'More filters' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Group by' }), { target: { value: 'requestType' } });
    expect(await screen.findByRole('region', { name: 'Extra-hours approval' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Swap' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Swap/ }));
    expect(screen.getByRole('combobox', { name: 'Request type' })).toHaveValue('Swap');
    expect(screen.getByRole('button', { name: 'Remove Request type filter: Swap' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Remove Group by filter/ })).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox', { name: 'Group by' }), { target: { value: 'advisor' } });
    expect(await screen.findByRole('region', { name: 'Rania Fouad' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Unassigned' })).toBeInTheDocument();
  });

  it('sends search, status and paging to the server and keeps pagination as the server provides it', async () => {
    const fetch = mockApi(coordinator, {
      'GET /api/workflow-dashboard?q=Sara&status=Pending+Approval&page=1': () => response(dashboard),
    });
    mount('/workflow-dashboard?q=Sara&status=Pending%20Approval&group=studentType&page=1');
    expect(await screen.findByText('Sara Advising')).toBeInTheDocument();
    expect(screen.getByText('Omar Normal')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/workflow-dashboard?q=Sara&status=Pending+Approval&page=1', expect.objectContaining({ credentials: 'include' }));
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  });

  it('renders an unfiltered empty state', async () => {
    mockApi(coordinator, {
      'GET /api/workflow-dashboard?page=1': () => response({
        term: dashboard.term,
        items: [],
        groups: { studentType: [], requestType: [], advisor: [] },
        totals: { students: 0, awaitingRequests: 0 },
        total: 0,
        page: 1,
        pageSize: 25,
      }),
    });
    mount();
    expect(await screen.findByText('No pending work yet')).toBeInTheDocument();
  });

  it('renders a filtered empty state', async () => {
    mockApi(coordinator, {
      'GET /api/workflow-dashboard?q=No+Such+Student&page=1': () => response({
        ...dashboard,
        items: [],
        groups: { studentType: [], requestType: [], advisor: [] },
        totals: { students: 0, awaitingRequests: 0 },
        total: 0,
      }),
    });
    mount('/workflow-dashboard?q=No%20Such%20Student');
    expect(await screen.findByText('No pending work matches these filters')).toBeInTheDocument();
  });

  it('renders the server error state', async () => {
    mockApi(coordinator, {
      'GET /api/workflow-dashboard?page=1': () => response({ message: 'Workflow dashboard unavailable' }, 503),
    });
    mount();
    expect(await screen.findByText('Workflow dashboard unavailable')).toBeInTheDocument();
  });

  it.each([
    advisor,
    administrator,
  ])('denies non-coordinator role $role', async (actor) => {
    mockApi(actor);
    mount();
    expect(await screen.findByRole('heading', { name: 'This page is not available to your role.' })).toBeInTheDocument();
  });
});
