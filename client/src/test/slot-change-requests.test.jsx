import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const advisingStudent = {
  _id: 'advising-student-id', role: 'student', studentType: 'Advising', studentId: '64-12345',
  fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg',
};
const normalStudent = { ...advisingStudent, _id: 'normal-student-id', studentType: 'Normal', studentId: '64-54321' };
const advisor = { _id: 'advisor-id', role: 'advisor', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg' };

const schedule = {
  status: 'Ready for Student Review',
  courses: [{
    code: 'CSEN 501',
    name: 'Test Course',
    groups: [{
      slotId: 'slot-1',
      type: 'Tutorial',
      groupNumber: 1,
      sessions: [{ day: 'Saturday', startTime: '10:00', endTime: '11:30', room: 'C7.01' }],
    }],
  }],
  calendar: [{
    day: 'Saturday', startTime: '10:00', endTime: '11:30', room: 'C7.01',
    type: 'Tutorial', groupNumber: 1, code: 'CSEN 501', name: 'Test Course',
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
  student: { studentId: '64-12345', fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg' },
  advisor: { fullName: 'Rania Fouad' },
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

const mount = (path) => {
  const router = createMemoryRouter(
    [{ path: '*', element: <AuthProvider><App /></AuthProvider> }],
    { initialEntries: [path] },
  );
  return render(<RouterProvider router={router} />);
};

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

describe('slot-change requests (Reqs 40–42)', () => {
  it('Req 40 submits the slot selected on the week and the optional preference note', async () => {
    const fetch = mockApi(advisingStudent, {
      'GET /api/schedules/me': () => response(schedule),
      'GET /api/slot-change-requests/me': () => response({ items: [] }),
      'POST /api/slot-change-requests/me': () => response({ request: pending }, 201),
    });
    mount('/slot-change-requests');

    await screen.findByRole('heading', { name: 'Slot-change requests' });
    const slot = await screen.findByRole('button', { name: 'Tutorial 1 CSEN 501 C7.01' });
    fireEvent.click(slot);
    expect(slot).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(slot);
    expect(slot).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('button', { name: 'Submit request' })).not.toBeInTheDocument();
    fireEvent.click(slot);
    fireEvent.change(screen.getByLabelText('Preference note (optional)'), { target: { value: 'Sunday is preferred.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit request' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Your slot-change request was submitted');
    const submission = fetch.mock.calls.find(([path, options]) => path === '/api/slot-change-requests/me' && options.method === 'POST');
    expect(JSON.parse(submission[1].body)).toEqual({ currentSlotId: 'slot-1', note: 'Sunday is preferred.' });
  });

  it('keeps the calendar and request history visible without offering new requests after the deadline', async () => {
    mockApi(advisingStudent, {
      'GET /api/schedules/me': () => response({ ...schedule, canRequestSlotChange: false }),
      'GET /api/slot-change-requests/me': () => response({ items: [pending] }),
    });
    mount('/slot-change-requests');
    expect(await screen.findByText(/The advising deadline has passed/)).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Your weekly schedule' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Your requests' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tutorial 1 CSEN 501 C7.01' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to my requests' })).toHaveAttribute('href', '/my-requests');
  });

  it('Req 40 does not offer a slot while the schedule is not review-ready', async () => {
    mockApi(advisingStudent, {
      'GET /api/schedules/me': () => response({ ...schedule, status: 'Draft' }),
      'GET /api/slot-change-requests/me': () => response({ items: [] }),
    });
    mount('/slot-change-requests');

    expect(await screen.findByText('You can request a slot change only while your schedule is Ready for Student Review.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit request' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tutorial 1 CSEN 501 C7.01' })).not.toBeInTheDocument();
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
      'GET /api/schedules/me': () => response(schedule),
      'GET /api/slot-change-requests/me': () => response({ items: [pending, approved] }),
    });
    mount('/slot-change-requests');

    const list = await screen.findByRole('list', { name: 'Your slot-change requests' });
    expect(within(list).getByText('Pending')).toBeInTheDocument();
    expect(within(list).getByText('Approved')).toBeInTheDocument();
    expect(within(list).getAllByText('Preference note: Sunday is preferred.')).toHaveLength(2);
    expect(within(list).getByText('Response note: Moved to Sunday.')).toBeInTheDocument();
    expect(within(list).getByText(/Tutorial 2, Sunday, 12:00–13:30, room C7.02/)).toBeInTheDocument();
  });

  it('Req 42 withdraws a pending request only after confirmation and refreshes its status', async () => {
    let current = pending;
    const fetch = mockApi(advisingStudent, {
      'GET /api/schedules/me': () => response(schedule),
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
    expect(await screen.findByRole('list', { name: 'Your slot-change requests' })).toHaveTextContent('Withdrawn');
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

describe('slot-change decision (Reqs 46–48)', () => {
  it('selects a free replacement on the week and approves that group without asking again', async () => {
    const clear = {
      id: 'slot-clear',
      course: { code: 'CSEN 501', name: 'Test Course' },
      type: 'Tutorial',
      groupNumber: 3,
      sessions: [{ day: 'Monday', startTime: '11:45', endTime: '13:15', room: 'C7.03' }],
      remainingCapacity: 18,
      clashes: [],
    };
    const clashing = {
      id: 'slot-clash',
      course: { code: 'CSEN 501', name: 'Test Course' },
      type: 'Tutorial',
      groupNumber: 2,
      sessions: [{ day: 'Saturday', startTime: '10:00', endTime: '11:30', room: 'C7.02' }],
      remainingCapacity: 20,
      clashes: ['MATH 501 Lecture group 1 (Saturday 10:00-11:30)'],
    };
    const fetch = mockApi(advisor, {
      'GET /api/slot-change-requests/request-1': () => response({
        request: pending,
        scheduleStatus: 'Ready for Student Review',
        canApprove: true,
        canReject: true,
        alternatives: [clashing, clear],
      }),
      'GET /api/schedules/students/64-12345': () => response(schedule),
      'PATCH /api/slot-change-requests/request-1/decision': () => response({ request: { ...pending, status: 'Approved' } }),
    });
    mount('/slot-change-requests/request-1');

    expect(await screen.findByText('Tutorial 1 · C7.01')).toBeInTheDocument();
    expect(screen.getByText('Timetable clash with MATH 501 Lecture group 1 (Saturday 10:00-11:30)')).toBeInTheDocument();
    const clashOption = screen.getByRole('radio', { name: /Tutorial 2/ });
    expect(clashOption).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: /Tutorial 3/ }));
    expect(screen.getByText('Tutorial 3 · C7.03')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Approve request' }));
    const dialog = screen.getByRole('dialog', { name: 'Approve this request?' });
    expect(within(dialog).queryByLabelText('Replacement group')).not.toBeInTheDocument();
    expect(dialog).toHaveTextContent('Current tutorial group');
    expect(dialog).toHaveTextContent('CSEN 501 Tutorial 1');
    expect(dialog).toHaveTextContent('Saturday, 10:00–11:30, room C7.01');
    expect(dialog).toHaveTextContent('New tutorial group');
    expect(dialog).toHaveTextContent('CSEN 501 Tutorial 3');
    expect(dialog).toHaveTextContent('Monday, 11:45–13:15, room C7.03');
    expect(dialog).toHaveTextContent('This decision cannot be changed.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve request' }));

    expect(await screen.findByRole('status')).toHaveTextContent('The request was approved and the student\'s schedule was updated.');
    const decision = fetch.mock.calls.find(([path]) => path === '/api/slot-change-requests/request-1/decision');
    expect(JSON.parse(decision[1].body)).toEqual({ decision: 'Approved', replacementSlotId: 'slot-clear', responseNote: '' });
  });
});
