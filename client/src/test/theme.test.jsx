import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';
import { THEME_STORAGE_KEY } from '../utils/theme.js';

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
const admin = { _id: 'admin-id', role: 'admin', fullName: 'Mona Admin', email: 'mona@guc.edu.eg' };

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('fetch', vi.fn(async (path) => {
    if (path === '/api/auth/me') return response({ user: admin });
    return response({ notifications: [] });
  }));
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});
afterEach(() => vi.unstubAllGlobals());

describe('dark mode toggle', () => {
  it('switches the theme from the top bar and remembers the choice', async () => {
    render(<MemoryRouter initialEntries={['/profile']}><AuthProvider><App /></AuthProvider></MemoryRouter>);
    const toggle = await screen.findByRole('button', { name: 'Dark mode' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(document.documentElement.dataset.theme).toBe('light');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    fireEvent.click(toggle);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('starts from a saved dark choice', async () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    render(<MemoryRouter initialEntries={['/profile']}><AuthProvider><App /></AuthProvider></MemoryRouter>);
    expect(await screen.findByRole('button', { name: 'Dark mode' })).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('offers the toggle on the sign-in page before anyone is signed in', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response({ message: 'Not signed in' }, 401)));
    render(<MemoryRouter initialEntries={['/login']}><AuthProvider><App /></AuthProvider></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'Sign in to Diwan' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dark mode' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });

  it('reveals the new theme from the toggle through a view transition', async () => {
    let finish;
    const startViewTransition = vi.fn((update) => {
      update();
      return { ready: Promise.resolve(), finished: new Promise((resolve) => { finish = resolve; }) };
    });
    const animate = vi.fn();
    document.startViewTransition = startViewTransition;
    document.documentElement.animate = animate;
    try {
      render(<MemoryRouter initialEntries={['/profile']}><AuthProvider><App /></AuthProvider></MemoryRouter>);
      const toggle = await screen.findByRole('button', { name: 'Dark mode' });

      fireEvent.click(toggle);
      expect(startViewTransition).toHaveBeenCalledTimes(1);
      expect(document.documentElement.dataset.themeReveal).toBe('');
      expect(document.documentElement.dataset.theme).toBe('dark');
      expect(toggle).toHaveAttribute('aria-pressed', 'true');
      // The new theme grows as a circle from nothing over the new-page snapshot
      await waitFor(() => expect(animate).toHaveBeenCalledTimes(1));
      const [keyframes, options] = animate.mock.calls[0];
      expect(keyframes.clipPath[0]).toMatch(/^circle\(0px at /);
      expect(options.pseudoElement).toBe('::view-transition-new(root)');
      finish();
      await waitFor(() => expect(document.documentElement.dataset.themeReveal).toBeUndefined());

      fireEvent.click(toggle);
      expect(document.documentElement.dataset.theme).toBe('light');
      finish();
      await waitFor(() => expect(document.documentElement.dataset.themeReveal).toBeUndefined());
    } finally {
      delete document.startViewTransition;
      delete document.documentElement.animate;
    }
  });
});
