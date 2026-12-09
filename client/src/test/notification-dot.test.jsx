import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
const people = {
  administrator: { _id: 'admin-id', role: 'admin', fullName: 'Mona Admin', email: 'mona@guc.edu.eg' },
  coordinator: { _id: 'coordinator-id', role: 'coordinator', fullName: 'Tarek Hosny', email: 'tarek@guc.edu.eg' },
  advisor: { _id: 'advisor-id', role: 'advisor', fullName: 'Rania Fouad', email: 'rania@guc.edu.eg', inAdvisingSystem: true },
  'normal student': { _id: 'student-1', role: 'student', studentType: 'Normal', studentId: '61-9999', fullName: 'Omar Said', email: 'omar@student.guc.edu.eg' },
  'advising student': { _id: 'student-2', role: 'student', studentType: 'Advising', studentId: '61-1234', fullName: 'Sara Ali', email: 'sara@student.guc.edu.eg' },
};
const UNREAD = 'You have unread notifications';

// Answers the session, the unread count and the inbox; anything else gets an empty success
function mockApi(user, { unread = 0, notifications = [] } = {}) {
  const state = { unread };
  vi.stubGlobal('fetch', vi.fn(async (path, options = {}) => {
    if (path === '/api/auth/me') return response({ user });
    if (path === '/api/notifications/unread-count') return response({ unreadCount: state.unread });
    if (path === '/api/notifications') return response({ notifications });
    if (options.method === 'PATCH' && path.startsWith('/api/notifications/')) {
      state.unread = 0;
      return response({ notification: { ...notifications[0], isRead: true } });
    }
    return response({ data: [], total: 0 });
  }));
  return state;
}

const mount = (path) => render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

describe('unread notifications dot on the bell', () => {
  for (const [role, user] of Object.entries(people)) {
    it(`shows for a ${role} with unread notifications`, async () => {
      mockApi(user, { unread: 3 });
      mount('/profile');
      const bell = await screen.findByRole('link', { name: 'Notifications' });
      await waitFor(() => expect(bell).toHaveAccessibleDescription(UNREAD));
    });
  }

  it('stays hidden when everything is read', async () => {
    mockApi(people.coordinator, { unread: 0 });
    mount('/profile');
    const bell = await screen.findByRole('link', { name: 'Notifications' });
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/notifications/unread-count', expect.anything()));
    expect(bell).not.toHaveAccessibleDescription(UNREAD);
  });

  it('disappears as soon as the last unread notification is marked read', async () => {
    const notification = { id: 'n-1', message: 'Your schedule is ready.', isRead: false, link: null, createdAt: '2026-11-20T10:00:00.000Z' };
    mockApi(people.advisor, { unread: 1, notifications: [notification] });
    mount('/notifications');
    const bell = await screen.findByRole('link', { name: 'Notifications' });
    await waitFor(() => expect(bell).toHaveAccessibleDescription(UNREAD));

    fireEvent.click(await screen.findByRole('button', { name: 'Mark as read' }));
    expect(await screen.findByRole('heading', { name: 'All caught up' })).toBeInTheDocument();
    await waitFor(() => expect(bell).not.toHaveAccessibleDescription(UNREAD));
  });
});
