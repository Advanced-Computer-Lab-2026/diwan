import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const advisingStudent = {
  _id: 'advising-student-id', role: 'student', studentType: 'Advising', studentId: '64-12345',
  fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg',
};
const normalStudent = { ...advisingStudent, _id: 'normal-student-id', studentType: 'Normal', studentId: '64-54321' };

const schedule = {
  status: 'Ready for Student Review',
  courses: [{
    code: 'CSEN 501',
    name: 'Test Course',
    groups: [{ slotId: 'slot-1', type: 'Tutorial', groupNumber: 1 }],
  }],
};
const pending = {
  id: 'request-1',
  termId: 'term-1',
  currentSlotId: 'slot-1',
  currentSlot: {
    id: 'slot-1', course: { code: 'CSEN 501', name: 'Test Course' }, type: 'Tutorial', groupNumber: 1,
    sessions: [{ day: 'Saturday', startTime: '10:00', endTime: '11:30', room: 'C7.01' }],
  },
  replacementSlotId: null,
  replacementSlot: null,
  note: 'Sunday is preferred.',
  status: 'Pending',
  responseNote: '',
  decidedAt: null,
  createdAt: '2026-11-01T10:00:00.000Z',
};

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

function mockApi(user = advisingStudent, handlers = {}) {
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

const mount = (path) => render(
  <MemoryRouter initialEntries={[path]}>
    <AuthProvider><App /></AuthProvider>
  </MemoryRouter>,
);

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

describe('slot-change requests (Reqs 40–42)', () => {
  it('Req 40 submits one assigned slot and the optional preference note', async () => {
    const fetch = mockApi(advisingStudent, {
      'GET /api/schedules/me': () => response(schedule),
      'POST /api/slot-change-requests/me': () => response({ request: pending }, 201),
    });
    mount('/slot-change-requests/new');

    await screen.findByRole('heading', { name: 'Request a slot change' });
    fireEvent.change(await screen.findByLabelText('Assigned course slot'), { target: { value: 'slot-1' } });
    fireEvent.change(screen.getByLabelText('Preference note (optional)'), { target: { value: 'Sunday is preferred.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit request' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Your slot-change request was submitted');
    const submission = fetch.mock.calls.find(([path, options]) => path === '/api/slot-change-requests/me' && options.method === 'POST');
    expect(JSON.parse(submission[1].body)).toEqual({ currentSlotId: 'slot-1', note: 'Sunday is preferred.' });
  });

  it('Req 40 does not show the submission form while the schedule is not review-ready', async () => {
    mockApi(advisingStudent, {
      'GET /api/schedules/me': () => response({ ...schedule, status: 'Draft' }),
    });
    mount('/slot-change-requests/new');

    expect(await screen.findByText('A slot change can be requested only while your schedule is ready for review.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit request' })).not.toBeInTheDocument();
  });

  it('Req 41 shows request status, preference, staff response and approved replacement', async () => {
    const approved = {
      ...pending,
      id: 'request-approved',
      status: 'Approved',
      replacementSlotId: 'slot-2',
      replacementSlot: {
        ...pending.currentSlot,
        id: 'slot-2',
        groupNumber: 2,
        sessions: [{ day: 'Sunday', startTime: '12:00', endTime: '13:30', room: 'C7.02' }],
      },
      responseNote: 'Moved to Sunday.',
    };
    mockApi(advisingStudent, {
      'GET /api/slot-change-requests/me': () => response({ items: [pending, approved] }),
    });
    mount('/slot-change-requests');

    const table = await screen.findByRole('table', { name: 'My slot-change requests' });
    expect(within(table).getByText('Pending')).toBeInTheDocument();
    expect(within(table).getByText('Approved')).toBeInTheDocument();
    expect(within(table).getAllByText('Sunday is preferred.')).toHaveLength(2);
    expect(within(table).getByText('Moved to Sunday.')).toBeInTheDocument();
    expect(within(table).getByText('Tutorial 2')).toBeInTheDocument();
  });

  it('Req 42 withdraws a pending request only after confirmation and refreshes its status', async () => {
    let current = pending;
    const fetch = mockApi(advisingStudent, {
      'GET /api/slot-change-requests/me': () => response({ items: [current] }),
      'PATCH /api/slot-change-requests/me/request-1/withdraw': () => {
        current = { ...pending, status: 'Withdrawn' };
        return response({ request: current });
      },
    });
    mount('/slot-change-requests');

    fireEvent.click(await screen.findByRole('button', { name: 'Withdraw request for CSEN 501' }));
    const dialog = screen.getByRole('dialog', { name: 'Withdraw this request?' });
    expect(dialog).toHaveTextContent('cannot be reopened');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Withdraw request' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Your slot-change request was withdrawn');
    expect(await screen.findByRole('table')).toHaveTextContent('Withdrawn');
    expect(fetch).toHaveBeenCalledWith('/api/slot-change-requests/me/request-1/withdraw', expect.objectContaining({ method: 'PATCH' }));
    expect(screen.queryByRole('button', { name: 'Withdraw request for CSEN 501' })).not.toBeInTheDocument();
  });

  it('keeps the list unavailable to normal students', async () => {
    const fetch = mockApi(normalStudent);
    mount('/slot-change-requests');
    expect(await screen.findByRole('heading', { name: 'This page is not available to your role.' })).toBeInTheDocument();
    expect(fetch.mock.calls.some(([path]) => path === '/api/slot-change-requests/me')).toBe(false);
  });
});
