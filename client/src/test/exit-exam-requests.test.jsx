import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const advisor = { _id: 'advisor-id', role: 'advisor', fullName: 'Sherif Galal', email: 'sherif.galal@guc.edu.eg', inAdvisingSystem: true };
const coordinator = { _id: 'coordinator-id', role: 'coordinator', fullName: 'Tarek Hosny', email: 'tarek.hosny@guc.edu.eg' };
const course = { id: 'course-1', code: 'MATH 301', name: 'Math III', creditHours: 4 };
const options = { student: { studentId: '61-1234', fullName: 'Sara Ali' }, course, offeredIn: [], blockingReason: null, pendingRequest: null };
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
      [OPTIONS]: () => response({ options: sent ? { ...options, pendingRequest: pending } : options }),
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
    mockApi(advisor, { [OPTIONS]: () => response({ options: { ...options, pendingRequest: pending } }) });
    mount(FORM);
    expect(await screen.findByText('MATH 301: exit exam requested')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send request' })).not.toBeInTheDocument();
  });

  it('is for Advisors only', async () => {
    mockApi(coordinator);
    mount(FORM);
    expect(await screen.findByText(/access denied|not allowed|permission/i)).toBeInTheDocument();
  });
});