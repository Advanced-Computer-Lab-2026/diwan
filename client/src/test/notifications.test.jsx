import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const advisor = { _id: 'advisor-id', role: 'advisor', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg' };
const linked = { id: 'n-1', message: 'Sara Ali (64-12345) requested a slot change.', isRead: false, link: '/students/64-12345', createdAt: '2026-11-01T10:00:00.000Z' };
const plain = { id: 'n-2', message: 'You were assigned Omar Hassan (64-10234) as an advising student.', isRead: true, link: null, createdAt: '2026-10-30T10:00:00.000Z' };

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

const mount = (path) => render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Req 5 and 117-121
describe('notifications page', () => {
  it('opens the page a notification is about', async () => {
    mockApi(advisor, { 'GET /api/notifications': () => response({ notifications: [linked, plain] }) });
    mount('/notifications');
    const item = (await screen.findByText(linked.message)).closest('li');
    expect(within(item).getByRole('link', { name: `Open: ${linked.message}` })).toHaveAttribute('href', '/students/64-12345');
    const plainItem = screen.getByText(plain.message).closest('li');
    expect(within(plainItem).queryByRole('link')).not.toBeInTheDocument();
  });

  it('marks a notification as read', async () => {
    const fetch = mockApi(advisor, {
      'GET /api/notifications': () => response({ notifications: [linked] }),
      'PATCH /api/notifications/n-1/read': () => response({ notification: { ...linked, isRead: true } }),
    });
    mount('/notifications');
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as read' }));
    expect(await screen.findByRole('heading', { name: 'All caught up' })).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/notifications/n-1/read', expect.objectContaining({ method: 'PATCH' }));
  });
});
