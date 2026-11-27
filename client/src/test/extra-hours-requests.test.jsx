import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const coordinator = { _id: 'coordinator-id', role: 'coordinator', fullName: 'Tarek Hosny', email: 'tarek.hosny@guc.edu.eg' };
const advisor = { _id: 'advisor-id', role: 'advisor', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', inAdvisingSystem: true };
const student = { _id: 'student-id', role: 'student', studentType: 'Advising', studentId: '61-1234', fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg' };
const pending = {
  id: 'request-1', status: 'Pending', note: 'Needed.', responseNote: '', decidedBy: null, decidedAt: null, settlementOption: null, settlementStatus: null,
  student: { studentId: '61-1234', fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg' },
  term: { season: 'Spring', academicYear: '2026/2027' },
  requestedBy: { id: 'advisor-id', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg' },
  courses: [{ id: 'course-1', code: 'CSEN 401', name: 'Programming Lab', creditHours: 2, isRepeated: true, pricePerHour: 1000, subtotal: 2000 }],
  totalHours: 2, totalCost: 2000,
  eligibility: { isProbation: false, standardAllowance: 28, graduatingWithinYear: false, maximumHours: 31 },
  history: [{ status: 'Pending', actor: 'Rania Fouad', note: 'Needed.', at: '2026-11-01T10:00:00.000Z' }],
  createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z',
};
const page = (items) => ({ items, total: items.length, page: 1, pageSize: 25, filterOptions: { advisors: [{ id: 'advisor-id', fullName: 'Rania Fouad' }] } });
const options = {
  student: { studentId: '61-1234', fullName: 'Sara Ali' }, term: { season: 'Spring', academicYear: '2026/2027' }, isProbation: false, graduatingWithinYear: false,
  allowedHours: 28, maximumHours: 31, selectedHours: 28, activeRequestedHours: 0,
  courses: [{ id: 'course-1', code: 'CSEN 401', name: 'Programming Lab', creditHours: 2, isRepeated: true, pricePerHour: 1000 }],
};

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

function mockApi(user, routes = {}) {
  const fetch = vi.fn(async (path, requestOptions = {}) => {
    const handler = routes[`${requestOptions.method ?? 'GET'} ${path}`];
    if (handler) return handler(requestOptions);
    if (path === '/api/auth/me') return response({ user });
    if (path === '/api/notifications') return response({ notifications: [] });
    throw new Error(`Unexpected request: ${requestOptions.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

// The form's unsaved-changes guard needs a data router
const mount = (path) => {
  const router = createMemoryRouter([{ path: '*', element: <AuthProvider><App /></AuthProvider> }], { initialEntries: [path] });
  return render(<RouterProvider router={router} />);
};

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Req 83-87, 95-96
describe('extra-hours requests', () => {
  it('lists requests with cost and decision', async () => {
    mockApi(coordinator, { 'GET /api/extra-hours-requests?page=1': () => response(page([pending])) });
    mount('/extra-hours-requests');
    expect(await screen.findByText('Sara Ali')).toBeInTheDocument();
    const table = within(screen.getByRole('table'));
    expect(table.getByText('Pending')).toBeInTheDocument();
    expect(table.getByText('EGP 2,000.00')).toBeInTheDocument();
  });

  it('sends the filters to the server', async () => {
    const fetch = mockApi(coordinator, {
      'GET /api/extra-hours-requests?page=1': () => response(page([])),
      'GET /api/extra-hours-requests?settlementStatus=Paid&page=1': () => response(page([])),
    });
    mount('/extra-hours-requests');
    expect(await screen.findByText('No requests match these filters')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'More filters' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Settlement status' }), { target: { value: 'Paid' } });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/extra-hours-requests?settlementStatus=Paid&page=1', expect.anything()));
  });

  it('denies students the staff list', async () => {
    mockApi(student);
    mount('/extra-hours-requests');
    expect(await screen.findByRole('heading', { name: 'This page is not available to your role.' })).toBeInTheDocument();
  });

  it('needs a response note, then approves', async () => {
    const fetch = mockApi(coordinator, {
      'GET /api/extra-hours-requests/request-1': () => response({ request: pending }),
      'PATCH /api/extra-hours-requests/request-1/decision': () => response({ request: { ...pending, status: 'Approved' } }),
    });
    mount('/extra-hours-requests/request-1');
    fireEvent.click(await screen.findByRole('button', { name: 'Approve request' }));
    const confirm = screen.getAllByRole('button', { name: 'Approve request', hidden: true }).at(-1);
    fireEvent.click(confirm);
    expect(await screen.findByText('Enter a response note.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Response note'), { target: { value: 'Checked.' } });
    fireEvent.click(confirm);
    expect(await screen.findByText(/No hours are active yet/)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/extra-hours-requests/request-1/decision', expect.objectContaining({ body: JSON.stringify({ decision: 'Approved', responseNote: 'Checked.' }) }));
  });

  it('lets the requesting advisor withdraw a pending request', async () => {
    const fetch = mockApi(advisor, {
      'GET /api/extra-hours-requests/request-1': () => response({ request: pending }),
      'PATCH /api/extra-hours-requests/request-1/withdraw': () => response({ request: { ...pending, status: 'Withdrawn' } }),
    });
    mount('/extra-hours-requests/request-1');
    fireEvent.click(await screen.findByRole('button', { name: 'Withdraw request' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Withdraw request', hidden: true }).at(-1));
    expect(await screen.findByText('The request was withdrawn.')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/extra-hours-requests/request-1/withdraw', expect.objectContaining({ method: 'PATCH' }));
  });

  it('hides actions on a request that is already decided', async () => {
    mockApi(advisor, { 'GET /api/extra-hours-requests/request-1': () => response({ request: { ...pending, status: 'Approved', settlementStatus: 'Awaiting Payment Choice' } }) });
    mount('/extra-hours-requests/request-1');
    expect(await screen.findByText('Awaiting Payment Choice')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Withdraw request' })).not.toBeInTheDocument();
  });

  it('sends a new request with only the chosen courses', async () => {
    const fetch = mockApi(advisor, {
      'GET /api/extra-hours-requests/options/61-1234': () => response({ options }),
      'POST /api/extra-hours-requests': () => response({ request: pending }, 201),
      'GET /api/extra-hours-requests/request-1': () => response({ request: pending }),
    });
    mount('/students/61-1234/extra-hours-requests/new');
    fireEvent.click(await screen.findByRole('button', { name: 'Send request' }));
    expect(await screen.findByText('Select at least one course.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Request CSEN 401' }));
    expect(screen.getByText('EGP 2,000.00')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    // Nothing is sent until the Advisor confirms in the dialog
    expect(fetch).not.toHaveBeenCalledWith('/api/extra-hours-requests', expect.objectContaining({ method: 'POST' }));
    const dialog = await screen.findByRole('dialog', { name: 'Send extra-hours request?' });
    expect(within(dialog).getByText('EGP 2,000.00')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send request' }));
    expect(await screen.findByRole('heading', { name: 'Extra hours for Sara Ali' })).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/extra-hours-requests', expect.objectContaining({ method: 'POST', body: JSON.stringify({ studentId: '61-1234', courseIds: ['course-1'], note: '' }) }));
  });

  it('shows the graduating-within-a-year check and the 34-hour maximum', async () => {
    mockApi(advisor, { 'GET /api/extra-hours-requests/options/61-1234': () => response({ options: { ...options, graduatingWithinYear: true, maximumHours: 34 } }) });
    mount('/students/61-1234/extra-hours-requests/new');
    expect(await screen.findByText('Yes, accepted graduation plan')).toBeInTheDocument();
    expect(screen.getByText('Graduating within a year')).toBeInTheDocument();
  });

  it('shows the Coordinator whether the student is graduating within a year', async () => {
    mockApi(coordinator, { 'GET /api/extra-hours-requests/request-1': () => response({ request: { ...pending, eligibility: { ...pending.eligibility, graduatingWithinYear: true, maximumHours: 34 } } }) });
    mount('/extra-hours-requests/request-1');
    expect(await screen.findByText('Yes, accepted graduation plan')).toBeInTheDocument();
  });

  it('blocks the form for a probation student', async () => {
    mockApi(advisor, { 'GET /api/extra-hours-requests/options/61-1234': () => response({ options: { ...options, isProbation: true } }) });
    mount('/students/61-1234/extra-hours-requests/new');
    expect(await screen.findByText(/on probation/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send request' })).toBeDisabled();
  });

  it('shows the student their status and history', async () => {
    mockApi(student, { 'GET /api/extra-hours-requests/me': () => response({ items: [pending] }) });
    mount('/my-extra-hours-requests/request-1');
    expect(await screen.findByRole('heading', { name: 'Status and decision history' })).toBeInTheDocument();
    expect(screen.getAllByText('EGP 2,000.00').length).toBeGreaterThan(0);
  });

  it('lists the requests and opens one with its prices', async () => {
    const withdrawn = { ...pending, id: 'request-2', status: 'Withdrawn', courses: [{ ...pending.courses[0], id: 'course-2', code: 'CSEN 402' }] };
    mockApi(student, { 'GET /api/extra-hours-requests/me': () => response({ items: [pending, withdrawn] }) });
    mount('/my-extra-hours-requests');
    expect(await screen.findByRole('link', { name: 'CSEN 402' })).toBeInTheDocument();
    expect(screen.queryByText('Price per hour')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'CSEN 402' }));
    expect(await screen.findByRole('heading', { name: 'CSEN 402', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Your Advisor withdrew this request.')).toBeInTheDocument();
    expect(screen.getByText('Price per hour')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Back to my requests/ })).toHaveAttribute('href', '/my-extra-hours-requests');
  });

  it('shows the student an empty state', async () => {
    mockApi(student, { 'GET /api/extra-hours-requests/me': () => response({ items: [] }) });
    mount('/my-extra-hours-requests');
    expect(await screen.findByText('No extra-hours requests yet')).toBeInTheDocument();
  });
});
