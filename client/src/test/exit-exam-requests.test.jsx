import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const advisor = { _id: 'advisor-id', role: 'advisor', fullName: 'Sherif Galal', email: 'sherif.galal@guc.edu.eg', inAdvisingSystem: true };
const student = { _id: 'student-id', role: 'student', studentType: 'Advising', studentId: '61-1234', fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg' };
const coordinator = { _id: 'coordinator-id', role: 'coordinator', fullName: 'Tarek Hosny', email: 'tarek.hosny@guc.edu.eg' };
const course = { id: 'course-1', code: 'MATH 301', name: 'Math III', creditHours: 4 };
const options = { student: { studentId: '61-1234', fullName: 'Sara Ali' }, course, offeredIn: [], blockingReason: null, latestRequest: null };
const pending = {
  id: 'request-1', student: { studentId: '61-1234', fullName: 'Sara Ali' }, course, status: 'Pending',
  reason: 'Not offered before graduation.', requestedBy: 'Sherif Galal', createdAt: '2026-11-10T10:00:00.000Z',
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

const FORM = '/students/61-1234/exit-exam-requests/new';
const OPTIONS = 'GET /api/exit-exam-requests/options/61-1234';

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Req 108
describe('exit-exam requests', () => {
  it('sends a request only after the Advisor confirms, then shows it as pending', async () => {
    let sent = false;
    const fetch = mockApi(advisor, {
      [OPTIONS]: () => response({ options: sent ? { ...options, latestRequest: pending } : options }),
      'POST /api/exit-exam-requests': () => { sent = true; return response({ request: pending }, 201); },
    });
    mount(FORM);
    expect(await screen.findByText('Math III')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByText('Explain the reason in at least 10 characters.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Why can this course not be placed/), { target: { value: 'Not offered before graduation.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(fetch).not.toHaveBeenCalledWith('/api/exit-exam-requests', expect.objectContaining({ method: 'POST' }));
    const dialog = await screen.findByRole('dialog', { name: 'Send exit-exam request?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send request' }));

    expect(await screen.findByText('MATH 301: exit exam requested')).toBeInTheDocument();
    expect(screen.getByText('The exit-exam request was sent to the Coordinator.')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/exit-exam-requests', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ studentId: '61-1234', courseId: 'course-1', reason: 'Not offered before graduation.' }),
    }));
  });

  it('explains why a student cannot get one and disables sending', async () => {
    const blockingReason = 'MATH 301 is offered in Spring 2026/2027, so it can be repeated before graduation.';
    mockApi(advisor, { [OPTIONS]: () => response({ options: { ...options, offeredIn: ['Spring 2026/2027'], blockingReason } }) });
    mount(FORM);
    expect(await screen.findByText(blockingReason)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send request' })).toBeDisabled();
    expect(screen.getByLabelText(/Why can this course not be placed/)).toBeDisabled();
  });

  it('shows the pending request instead of the form', async () => {
    mockApi(advisor, { [OPTIONS]: () => response({ options: { ...options, latestRequest: pending } }) });
    mount(FORM);
    expect(await screen.findByText('MATH 301: exit exam requested')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send request' })).not.toBeInTheDocument();
  });

  it('shows an approved request with the note and no form', async () => {
    const approved = { ...pending, status: 'Approved', responseNote: 'Confirmed.', decidedBy: 'Tarek Hosny' };
    mockApi(advisor, { [OPTIONS]: () => response({ options: { ...options, latestRequest: approved } }) });
    mount(FORM);
    expect(await screen.findByText('MATH 301: exit exam approved')).toBeInTheDocument();
    expect(screen.getByText('Confirmed.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send request' })).not.toBeInTheDocument();
  });

  it('shows a rejected request with the note and lets the Advisor send a new one', async () => {
    const rejected = { ...pending, status: 'Rejected', responseNote: 'Place it in the Summer term.', decidedBy: 'Tarek Hosny' };
    mockApi(advisor, { [OPTIONS]: () => response({ options: { ...options, latestRequest: rejected } }) });
    mount(FORM);
    expect(await screen.findByText('MATH 301: exit exam rejected')).toBeInTheDocument();
    expect(screen.getByText('Place it in the Summer term.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send request' })).toBeEnabled();
  });

  it('is for Advisors only', async () => {
    mockApi(coordinator);
    mount(FORM);
    expect(await screen.findByText(/access denied|not allowed|permission/i)).toBeInTheDocument();
  });
  // Req 109
  it('lists requests for the Coordinator and sends the filters to the server', async () => {
    const fetch = mockApi(coordinator, {
      'GET /api/exit-exam-requests?page=1': () => response({ items: [pending], total: 1, page: 1, pageSize: 25 }),
      'GET /api/exit-exam-requests?status=Pending&page=1': () => response({ items: [], total: 0, page: 1, pageSize: 25 }),
    });
    mount('/exit-exam-requests');
    expect(await screen.findByText('Sara Ali')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('Pending')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Pending' } });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/exit-exam-requests?status=Pending&page=1', expect.anything()));
  });

  it('approves only with a response note, after confirming', async () => {
    let decided = null;
    const fetch = mockApi(coordinator, {
      'GET /api/exit-exam-requests/request-1': () => response({ request: decided ?? pending }),
      'PATCH /api/exit-exam-requests/request-1/decision': () => {
        decided = { ...pending, status: 'Approved', responseNote: 'Confirmed.', decidedBy: 'Tarek Hosny', decidedAt: '2026-11-11T10:00:00.000Z' };
        return response({ request: decided });
      },
    });
    mount('/exit-exam-requests/request-1');
    fireEvent.click(await screen.findByRole('button', { name: 'Approve request' }));
    const dialog = await screen.findByRole('dialog', { name: 'Approve this exit exam?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve request' }));
    expect(await within(dialog).findByText('Enter a response note.')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalledWith('/api/exit-exam-requests/request-1/decision', expect.anything());

    fireEvent.change(within(dialog).getByLabelText('Response note (required)'), { target: { value: 'Confirmed.' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve request' }));
    expect(await screen.findByText(/The exit exam was approved/)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/exit-exam-requests/request-1/decision', expect.objectContaining({
      method: 'PATCH', body: JSON.stringify({ decision: 'Approved', responseNote: 'Confirmed.' }),
    }));
    expect(screen.queryByRole('button', { name: 'Approve request' })).not.toBeInTheDocument();
  });

  it('keeps Advisors out of the Coordinator list', async () => {
    mockApi(advisor);
    mount('/exit-exam-requests');
    expect(await screen.findByText(/access denied|not allowed|permission/i)).toBeInTheDocument();
  });
  // Req 115
  it('shows the student their requests with the status and the Coordinator response', async () => {
    const rejected = { ...pending, status: 'Rejected', responseNote: 'Place it in the Summer term.', decidedBy: 'Tarek Hosny', decidedAt: '2026-11-11T10:00:00.000Z' };
    mockApi(student, { 'GET /api/exit-exam-requests/me': () => response({ items: [rejected] }) });
    mount('/my-exit-exam-requests');
    const table = within(await screen.findByRole('table'));
    expect(table.getByText('MATH 301')).toBeInTheDocument();
    expect(table.getByText('Rejected')).toBeInTheDocument();
    expect(table.getByText('Your Advisor will place this course in a term instead.')).toBeInTheDocument();
    expect(table.getByText('Place it in the Summer term.')).toBeInTheDocument();
  });

  it('shows the student an empty state', async () => {
    mockApi(student, { 'GET /api/exit-exam-requests/me': () => response({ items: [] }) });
    mount('/my-exit-exam-requests');
    expect(await screen.findByText('No exit-exam requests')).toBeInTheDocument();
  });
});