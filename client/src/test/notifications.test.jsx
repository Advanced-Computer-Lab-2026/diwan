import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const advisor = {
  _id: 'advisor-id', role: 'advisor', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', inAdvisingSystem: true,
};
const student = {
  _id: 'student-id', role: 'student', studentType: 'Advising', fullName: 'Sara Ali',
  email: 'sara.ali@student.guc.edu.eg', studentId: '64-12345',
};
const coordinator = {
  _id: 'coordinator-id', role: 'coordinator', fullName: 'Tarek Hosny', email: 'tarek.hosny@guc.edu.eg',
};
const admin = {
  _id: 'admin-id', role: 'admin', fullName: 'Admin User', email: 'admin@guc.edu.eg',
};

// Sample inbox items covering the main req 117-121 shapes the page must render
const unreadSlotChange = {
  id: 'n-1',
  message: 'Sara Ali (64-12345) requested a slot change for CSEN 501.',
  isRead: false,
  link: '/slot-change-requests/abc',
  createdAt: '2026-11-01T10:00:00.000Z',
};
const readAssignment = {
  id: 'n-2',
  message: 'You were assigned Omar Hassan (64-10234) as an advising student.',
  isRead: true,
  link: null,
  createdAt: '2026-10-30T10:00:00.000Z',
};
const unreadPayment = {
  id: 'n-3',
  message: 'Your payment of EGP 1,600.00 by wallet was successful. Your approved extra hours and courses are now active.',
  isRead: false,
  link: '/my-payments/pay-1',
  createdAt: '2026-11-02T12:00:00.000Z',
};
const unreadReminder = {
  id: 'n-4',
  message: 'The advising deadline for Winter 2026/2027 is in 3 days (10 Nov 2026). 2 of your assigned students still have open schedules: Sara Ali (64-12345), Omar Hassan (64-10234).',
  isRead: false,
  link: '/students?advisor=me',
  createdAt: '2026-11-07T08:00:00.000Z',
};
const unreadRefund = {
  id: 'n/special',
  message: 'EGP 800.00 was refunded to your wallet because your advising schedule could not take the courses. Choose how to settle your extra-hours request again.',
  isRead: false,
  link: '/my-payments/pay-2',
  createdAt: '2026-11-08T09:00:00.000Z',
};

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

// routes: { 'GET /api/...': (options) => response(...) }. Unknown calls fail the test loudly
function mockApi(user, routes = {}) {
  const fetch = vi.fn(async (path, options = {}) => {
    const handler = routes[`${options.method ?? 'GET'} ${path}`];
    if (handler) return handler(options);
    if (path === '/api/auth/me') return response({ user });
    throw new Error(`Unexpected request: ${options.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const mount = (path = '/notifications') => render(
  <MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>,
);

const itemFor = (message) => screen.getByText(message).closest('li');

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Req 5 and 117-121: the Notifications page every role uses
describe('notifications page', () => {
  it('shows an empty inbox and no mark-all action', async () => {
    mockApi(advisor, { 'GET /api/notifications': () => response({ notifications: [] }) });
    mount();
    expect(await screen.findByRole('heading', { name: 'No notifications yet' })).toBeInTheDocument();
    expect(screen.getByText('New updates will appear here.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Mark all as read/i })).not.toBeInTheDocument();
  });

  it('lists notifications with unread count, New badges and Open links', async () => {
    mockApi(advisor, {
      'GET /api/notifications': () => response({ notifications: [unreadSlotChange, readAssignment] }),
    });
    mount();

    expect(await screen.findByRole('heading', { name: '1 unread' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Mark all as read/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to overview' })).toHaveAttribute('href', '/');

    const unread = itemFor(unreadSlotChange.message);
    expect(unread).toHaveClass('is-unread');
    expect(within(unread).getByText('New')).toBeInTheDocument();
    expect(within(unread).getByRole('button', { name: 'Mark as read' })).toBeInTheDocument();
    expect(within(unread).getByRole('link', { name: `Open: ${unreadSlotChange.message}` }))
      .toHaveAttribute('href', '/slot-change-requests/abc');

    const read = itemFor(readAssignment.message);
    expect(read).not.toHaveClass('is-unread');
    expect(within(read).queryByText('New')).not.toBeInTheDocument();
    expect(within(read).queryByRole('button', { name: 'Mark as read' })).not.toBeInTheDocument();
    expect(within(read).queryByRole('link')).not.toBeInTheDocument();
  });

  it('keeps focus on the next unread action and restores read history through All', async () => {
    mockApi(advisor, {
      'GET /api/notifications': () => response({ notifications: [unreadSlotChange, readAssignment, unreadReminder] }),
      'PATCH /api/notifications/n-1/read': () => response({}),
      'PATCH /api/notifications/n-4/read': () => response({}),
    });
    mount('/notifications?view=unread');
    expect(await screen.findByRole('button', { name: 'Unread (2)' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText(readAssignment.message)).toBeNull();
    const first = within(itemFor(unreadSlotChange.message)).getByRole('button', { name: 'Mark as read' });
    first.focus();
    fireEvent.click(first);
    await screen.findByRole('button', { name: 'Unread (1)' });
    const next = within(itemFor(unreadReminder.message)).getByRole('button', { name: 'Mark as read' });
    expect(next).toHaveFocus();
    fireEvent.click(next);
    expect(await screen.findByRole('heading', { name: 'All caught up' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'All', exact: true }));
    // Only the notifications on the page, not the top-bar breadcrumb
    expect(within(screen.getByRole('main')).getAllByRole('listitem')).toHaveLength(3);
  });

  it('shows the plural unread count for several new items', async () => {
    mockApi(advisor, {
      'GET /api/notifications': () => response({
        notifications: [unreadReminder, unreadSlotChange, readAssignment],
      }),
    });
    mount();
    expect(await screen.findByRole('heading', { name: '2 unread' })).toBeInTheDocument();
  });

  it('opens the page a notification is about, including query-string links', async () => {
    mockApi(advisor, {
      'GET /api/notifications': () => response({ notifications: [unreadSlotChange, unreadReminder, readAssignment] }),
    });
    mount();
    await screen.findByText(unreadSlotChange.message);
    expect(within(itemFor(unreadSlotChange.message)).getByRole('link', { name: `Open: ${unreadSlotChange.message}` }))
      .toHaveAttribute('href', '/slot-change-requests/abc');
    expect(within(itemFor(unreadReminder.message)).getByRole('link', { name: `Open: ${unreadReminder.message}` }))
      .toHaveAttribute('href', '/students?advisor=me');
    expect(within(itemFor(readAssignment.message)).queryByRole('link')).not.toBeInTheDocument();
  });

  it('marks one notification as read without reloading the list', async () => {
    const fetch = mockApi(advisor, {
      'GET /api/notifications': () => response({ notifications: [unreadSlotChange, unreadReminder] }),
      'PATCH /api/notifications/n-1/read': () => response({ notification: { ...unreadSlotChange, isRead: true } }),
    });
    mount();
    expect(await screen.findByRole('heading', { name: '2 unread' })).toBeInTheDocument();

    fireEvent.click(within(itemFor(unreadSlotChange.message)).getByRole('button', { name: 'Mark as read' }));

    expect(await screen.findByRole('heading', { name: '1 unread' })).toBeInTheDocument();
    expect(within(itemFor(unreadSlotChange.message)).queryByText('New')).not.toBeInTheDocument();
    expect(within(itemFor(unreadSlotChange.message)).queryByRole('button', { name: 'Mark as read' })).not.toBeInTheDocument();
    expect(within(itemFor(unreadReminder.message)).getByText('New')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/notifications/n-1/read', expect.objectContaining({ method: 'PATCH' }));
    expect(fetch.mock.calls.filter(([path]) => path === '/api/notifications')).toHaveLength(1);
  });

  it('marks every notification as read and hides the mark-all action', async () => {
    const fetch = mockApi(advisor, {
      'GET /api/notifications': () => response({ notifications: [unreadSlotChange, unreadReminder, readAssignment] }),
      'PATCH /api/notifications/read-all': () => response({ updated: 2 }),
    });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: /Mark all as read/i }));

    expect(await screen.findByRole('heading', { name: 'All caught up' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Mark all as read/i })).not.toBeInTheDocument();
    expect(screen.queryByText('New')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark as read' })).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/notifications/read-all', expect.objectContaining({ method: 'PATCH' }));
  });

  it('encodes special characters in a notification id when marking it read', async () => {
    const fetch = mockApi(student, {
      'GET /api/notifications': () => response({ notifications: [unreadRefund] }),
      'PATCH /api/notifications/n%2Fspecial/read': () => response({ notification: { ...unreadRefund, isRead: true } }),
    });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as read' }));
    expect(await screen.findByRole('heading', { name: 'All caught up' })).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/notifications/n%2Fspecial/read', expect.objectContaining({ method: 'PATCH' }));
  });

  it('keeps the unread state and shows the server message when mark-as-read fails', async () => {
    mockApi(advisor, {
      'GET /api/notifications': () => response({ notifications: [unreadSlotChange] }),
      'PATCH /api/notifications/n-1/read': () => response({ message: 'Notification not found' }, 404),
    });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as read' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Notification not found');
    expect(screen.getByRole('heading', { name: '1 unread' })).toBeInTheDocument();
    expect(within(itemFor(unreadSlotChange.message)).getByText('New')).toBeInTheDocument();
  });

  it('keeps unread items and shows the server message when mark-all fails', async () => {
    mockApi(advisor, {
      'GET /api/notifications': () => response({ notifications: [unreadSlotChange, unreadReminder] }),
      'PATCH /api/notifications/read-all': () => response({ message: 'Could not update your notifications' }, 500),
    });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: /Mark all as read/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not update your notifications');
    expect(screen.getByRole('heading', { name: '2 unread' })).toBeInTheDocument();
    expect(screen.getAllByText('New')).toHaveLength(2);
  });

  it('clears a previous action error after a successful mark-as-read', async () => {
    let failOnce = true;
    mockApi(advisor, {
      'GET /api/notifications': () => response({ notifications: [unreadSlotChange, unreadReminder] }),
      'PATCH /api/notifications/n-1/read': () => {
        if (failOnce) {
          failOnce = false;
          return response({ message: 'Could not update the notification' }, 500);
        }
        return response({ notification: { ...unreadSlotChange, isRead: true } });
      },
    });
    mount();
    expect(await screen.findByRole('heading', { name: '2 unread' })).toBeInTheDocument();
    const markFirst = () => fireEvent.click(within(itemFor(unreadSlotChange.message)).getByRole('button', { name: 'Mark as read' }));

    markFirst();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not update the notification');

    markFirst();
    expect(await screen.findByRole('heading', { name: '1 unread' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows a load error and retries the inbox', async () => {
    let attempts = 0;
    const fetch = mockApi(advisor, {
      'GET /api/notifications': () => {
        attempts += 1;
        if (attempts === 1) return response({ message: 'Could not load your notifications' }, 500);
        return response({ notifications: [unreadSlotChange] });
      },
    });
    mount();
    expect(await screen.findByRole('heading', { name: 'We could not load this page' })).toBeInTheDocument();
    expect(screen.getByText('Could not load your notifications')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(unreadSlotChange.message)).toBeInTheDocument();
    expect(fetch.mock.calls.filter(([path]) => path === '/api/notifications')).toHaveLength(2);
  });

  it('is available from the sidebar for every signed-in role', async () => {
    for (const user of [advisor, student, coordinator, admin]) {
      vi.unstubAllGlobals();
      vi.stubGlobal('scrollTo', vi.fn());
      mockApi(user, { 'GET /api/notifications': () => response({ notifications: [] }) });
      const view = mount('/');
      expect(await screen.findByRole('link', { name: 'Notifications' })).toHaveAttribute('href', '/notifications');
      view.unmount();
    }
  });

  it('renders student payment and refund notifications with their Open links', async () => {
    mockApi(student, {
      'GET /api/notifications': () => response({ notifications: [unreadRefund, unreadPayment] }),
    });
    mount();
    await screen.findByRole('heading', { name: '2 unread' });
    expect(within(itemFor(unreadPayment.message)).getByRole('link', { name: `Open: ${unreadPayment.message}` }))
      .toHaveAttribute('href', '/my-payments/pay-1');
    expect(within(itemFor(unreadRefund.message)).getByRole('link', { name: `Open: ${unreadRefund.message}` }))
      .toHaveAttribute('href', '/my-payments/pay-2');
  });

  it('keeps already-read items when marking all as read', async () => {
    mockApi(advisor, {
      'GET /api/notifications': () => response({ notifications: [unreadSlotChange, readAssignment] }),
      'PATCH /api/notifications/read-all': () => response({ updated: 1 }),
    });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: /Mark all as read/i }));
    expect(await screen.findByRole('heading', { name: 'All caught up' })).toBeInTheDocument();
    expect(screen.getByText(readAssignment.message)).toBeInTheDocument();
    expect(screen.getByText(unreadSlotChange.message)).toBeInTheDocument();
  });

  it('marks an unread notification as read when it is opened', async () => {
    const fetch = mockApi(advisor, {
      'GET /api/notifications': () => response({ notifications: [unreadSlotChange] }),
      'PATCH /api/notifications/n-1/read': () => response({ notification: { ...unreadSlotChange, isRead: true } }),
    });
    mount();
    fireEvent.click(await screen.findByRole('link', { name: `Open: ${unreadSlotChange.message}` }));

    expect(fetch).toHaveBeenCalledWith('/api/notifications/n-1/read', expect.objectContaining({ method: 'PATCH' }));
    expect(screen.queryByText(unreadSlotChange.message)).not.toBeInTheDocument();
  });

  it('opens the page even when marking it read fails', async () => {
    const fetch = mockApi(advisor, {
      'GET /api/notifications': () => response({ notifications: [unreadSlotChange] }),
      'PATCH /api/notifications/n-1/read': () => response({ message: 'Notification not found' }, 404),
    });
    mount();
    fireEvent.click(await screen.findByRole('link', { name: `Open: ${unreadSlotChange.message}` }));

    expect(fetch).toHaveBeenCalledWith('/api/notifications/n-1/read', expect.objectContaining({ method: 'PATCH' }));
    expect(screen.queryByText(unreadSlotChange.message)).not.toBeInTheDocument();
  });

  it('does not mark an already-read notification again when it is opened', async () => {
    const readWithLink = { ...readAssignment, link: '/students?advisor=me' };
    const fetch = mockApi(advisor, {
      'GET /api/notifications': () => response({ notifications: [readWithLink] }),
    });
    mount();
    fireEvent.click(await screen.findByRole('link', { name: `Open: ${readWithLink.message}` }));

    expect(fetch.mock.calls.some(([, options]) => options?.method === 'PATCH')).toBe(false);
  });
});
