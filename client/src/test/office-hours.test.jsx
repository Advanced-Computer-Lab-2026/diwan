import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';
import { getNavigation } from '../config/navigation.js';
import { canBookOfficeHours } from '../services/access.js';
import { BELL_REQUEST, pageCalls } from './shell-requests.js';

const student = {
  _id: 'student-id', role: 'student', studentType: 'Advising', studentId: '64-10234',
  fullName: 'Omar Hassan', email: 'omar.hassan@student.guc.edu.eg',
};
const advisor = { _id: 'advisor-id', role: 'advisor', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', inAdvisingSystem: true };

// Mon 14 Dec 2026, 10:00-10:30 Cairo
const slot = (id, extra = {}) => ({
  id, startsAt: '2026-12-14T08:00:00.000Z', endsAt: '2026-12-14T08:30:00.000Z', location: 'C7.201',
  bookingClosesAt: '2026-12-13T20:00:00.000Z', bookable: true, unavailableReason: null, ...extra,
});
const mine = (overrides = {}) => ({
  advisor: { fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg' },
  noticeHours: 12,
  booking: null,
  items: [slot('slot-1'), slot('slot-2', {
    startsAt: '2026-12-10T08:00:00.000Z', endsAt: '2026-12-10T08:30:00.000Z', bookable: false,
    unavailableReason: 'Office hours must be booked at least 12 hours before they start.',
  })],
  past: [],
  ...overrides,
});
const advisorSlot = (id, extra = {}) => ({
  id, startsAt: '2026-12-14T08:00:00.000Z', endsAt: '2026-12-14T08:30:00.000Z', location: 'C7.201',
  status: 'Free', bookedBy: null, bookedAt: null, ...extra,
});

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

// Sprint 3 office hours: the advising student's page
describe('booking office hours as an advising student', () => {
  it('books a free slot after confirmation and shows the booking', async () => {
    let data = mine();
    const fetch = mockApi(student, {
      'GET /api/office-hours/me': () => response(data),
      'PATCH /api/office-hours/me/slot-1/book': () => {
        data = mine({ booking: { ...slot('slot-1'), canCancel: true }, items: [] });
        return response({ booking: data.booking });
      },
    });
    mount('/my-office-hours');
    expect(await screen.findByText('rania.fouad@guc.edu.eg')).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Free office hours with Rania Fouad' });
    expect(within(table).getByText('Mon 14 Dec 2026, 10:00–10:30')).toBeInTheDocument();
    expect(screen.getByText('You have no upcoming office hour. Book one of the free slots below.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Book the office hour on Mon 14 Dec 2026, 10:00–10:30' }));
    expect(await screen.findByRole('heading', { name: 'Book this office hour?' })).toBeInTheDocument();
    confirmIn('Book office hour');
    expect(await screen.findByText(/Your office hour on Mon 14 Dec 2026, 10:00–10:30 is booked\. Your advisor has been notified\./)).toBeInTheDocument();
    expect(callsTo(fetch, 'PATCH', '/api/office-hours/me/slot-1/book')).toHaveLength(1);
    expect(await screen.findByRole('button', { name: 'Cancel booking' })).toBeInTheDocument();
  });

  it('explains why a slot inside the 12-hour window cannot be booked', async () => {
    mockApi(student, { 'GET /api/office-hours/me': () => response(mine()) });
    mount('/my-office-hours');
    expect(await screen.findByText('Office hours must be booked at least 12 hours before they start.')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Book the office hour/ })).toHaveLength(1);
  });

  it('shows the server message when the slot was just taken', async () => {
    mockApi(student, {
      'GET /api/office-hours/me': () => response(mine()),
      'PATCH /api/office-hours/me/slot-1/book': () => response({ message: 'This office hour was just booked by someone else. Choose another one.' }, 409),
    });
    mount('/my-office-hours');
    fireEvent.click(await screen.findByRole('button', { name: /^Book the office hour on Mon 14 Dec/ }));
    confirmIn('Book office hour');
    expect(await screen.findByText('This office hour was just booked by someone else. Choose another one.')).toBeInTheDocument();
  });

  it('cancels a booking after confirmation', async () => {
    let data = mine({ booking: { ...slot('slot-1'), canCancel: true } });
    const fetch = mockApi(student, {
      'GET /api/office-hours/me': () => response(data),
      'PATCH /api/office-hours/me/slot-1/cancel': () => {
        data = mine();
        return response({ officeHour: slot('slot-1') });
      },
    });
    mount('/my-office-hours');
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel booking' }));
    expect(await screen.findByRole('heading', { name: 'Cancel this booking?' })).toBeInTheDocument();
    confirmIn('Cancel booking');
    expect(await screen.findByText(/Your booking was cancelled/)).toBeInTheDocument();
    expect(callsTo(fetch, 'PATCH', '/api/office-hours/me/slot-1/cancel')).toHaveLength(1);
  });

  it('does not offer cancelling inside the 12-hour window', async () => {
    mockApi(student, { 'GET /api/office-hours/me': () => response(mine({ booking: { ...slot('slot-1'), canCancel: false } })) });
    mount('/my-office-hours');
    expect(await screen.findByText('It starts in less than 12 hours, so it can no longer be cancelled.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument();
  });

  it('explains that office hours need an advisor', async () => {
    mockApi(student, { 'GET /api/office-hours/me': () => response(mine({ advisor: null, items: [] })) });
    mount('/my-office-hours');
    expect(await screen.findByRole('heading', { name: 'No advisor yet' })).toBeInTheDocument();
  });
});

// Sprint 3 office hours: the advisor's page
describe('publishing office hours as an advisor', () => {
  it('lists upcoming slots with who booked them', async () => {
    mockApi(advisor, {
      'GET /api/office-hours?when=upcoming&page=1': () => response({
        items: [advisorSlot('slot-1'), advisorSlot('slot-2', { status: 'Booked', bookedBy: { studentId: '64-10234', fullName: 'Omar Hassan', email: 'omar.hassan@student.guc.edu.eg' } })],
        total: 2, page: 1, pageSize: 25,
      }),
    });
    mount('/office-hours');
    const table = await screen.findByRole('table', { name: 'Upcoming office hours' });
    expect(within(table).getByText('Omar Hassan')).toBeInTheDocument();
    expect(within(table).getByText('Booked')).toBeInTheDocument();
    expect(within(table).getByText('Free')).toBeInTheDocument();
    // Only the free slot can be deleted
    expect(within(table).getAllByRole('button', { name: /^Delete the office hour/ })).toHaveLength(1);
  });

  it('adds a slot and keeps the location for the next one', async () => {
    const fetch = mockApi(advisor, {
      'GET /api/office-hours?when=upcoming&page=1': () => response({ items: [], total: 0, page: 1, pageSize: 25 }),
      'POST /api/office-hours': () => response({ officeHour: advisorSlot('slot-new') }, 201),
    });
    mount('/office-hours');
    expect(await screen.findByText('No upcoming office hours yet')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add office hour' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Fill in the date, start time, end time and location.');
    expect(callsTo(fetch, 'POST', '/api/office-hours')).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-14' } });
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '10:00' } });
    fireEvent.change(screen.getByLabelText('End time'), { target: { value: '10:30' } });
    fireEvent.change(screen.getByLabelText('Location'), { target: { value: ' C7.201 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add office hour' }));
    expect(await screen.findByText(/The office hour was added/)).toBeInTheDocument();
    const [[, init]] = callsTo(fetch, 'POST', '/api/office-hours');
    expect(JSON.parse(init.body)).toEqual({ date: '2026-12-14', startTime: '10:00', endTime: '10:30', location: 'C7.201' });
    expect(screen.getByLabelText('Location')).toHaveValue('C7.201');
    expect(screen.getByLabelText('Date')).toHaveValue('');
  });

  it('shows the server message when a slot overlaps', async () => {
    mockApi(advisor, {
      'GET /api/office-hours?when=upcoming&page=1': () => response({ items: [], total: 0, page: 1, pageSize: 25 }),
      'POST /api/office-hours': () => response({ message: 'This time overlaps one of your other office hours.' }, 409),
    });
    mount('/office-hours');
    await screen.findByText('No upcoming office hours yet');
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-14' } });
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '10:00' } });
    fireEvent.change(screen.getByLabelText('End time'), { target: { value: '10:30' } });
    fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'C7.201' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add office hour' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This time overlaps one of your other office hours.');
  });

  it('deletes a free slot after confirmation and switches to past slots', async () => {
    const fetch = mockApi(advisor, {
      'GET /api/office-hours?when=upcoming&page=1': () => response({ items: [advisorSlot('slot-1')], total: 1, page: 1, pageSize: 25 }),
      'DELETE /api/office-hours/slot-1': () => response({ officeHour: advisorSlot('slot-1') }),
      'GET /api/office-hours?when=past&page=1': () => response({ items: [], total: 0, page: 1, pageSize: 25 }),
    });
    mount('/office-hours');
    fireEvent.click(await screen.findByRole('button', { name: /^Delete the office hour/ }));
    expect(await screen.findByRole('heading', { name: 'Delete this office hour?' })).toBeInTheDocument();
    confirmIn('Delete office hour');
    expect(await screen.findByText('The office hour was deleted.')).toBeInTheDocument();
    expect(callsTo(fetch, 'DELETE', '/api/office-hours/slot-1')).toHaveLength(1);

    fireEvent.click(screen.getByRole('tab', { name: 'Past' }));
    expect(await screen.findByText('No past office hours yet')).toBeInTheDocument();
  });
});

describe('office-hour access', () => {
  it('shows the pages only to advising students and advisors', () => {
    expect(canBookOfficeHours({ role: 'advising-student' })).toBe(true);
    for (const role of ['normal-student', 'advisor', 'coordinator', 'administrator']) expect(canBookOfficeHours({ role })).toBe(false);
    expect(getNavigation({ role: 'advising-student', studentId: '64-10234' }).some((item) => item.to === '/my-office-hours')).toBe(true);
    expect(getNavigation({ role: 'normal-student', studentId: '67-10112' }).some((item) => item.to === '/my-office-hours')).toBe(false);
    expect(getNavigation({ role: 'advisor' }).some((item) => item.to === '/office-hours')).toBe(true);
    expect(getNavigation({ role: 'coordinator' }).some((item) => item.to === '/office-hours')).toBe(false);
  });

  it('denies a normal student the booking page without calling the API', async () => {
    const fetch = mockApi({ ...student, studentType: 'Normal' });
    mount('/my-office-hours');
    expect(await screen.findByRole('heading', { name: 'This page is not available to your role.' })).toBeInTheDocument();
    expect(pageCalls(fetch).some(([path]) => path.startsWith('/api/office-hours'))).toBe(false);
  });
});
