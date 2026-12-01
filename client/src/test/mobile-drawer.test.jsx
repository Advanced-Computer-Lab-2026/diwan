import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';
import { PHONE_QUERY } from '../hooks/use-media-query.js';

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
const admin = { _id: 'admin-id', role: 'admin', fullName: 'Mona Admin', email: 'mona@guc.edu.eg' };

// Pretends the window is phone-sized (or not) for the CSS breakpoint the shell listens to
function stubScreen(phone) {
  vi.stubGlobal('matchMedia', vi.fn((query) => ({
    matches: phone && query === PHONE_QUERY,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })));
}

function renderAt(path) {
  render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
}

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('fetch', vi.fn(async (path) => (path === '/api/auth/me' ? response({ user: admin }) : response({ notifications: [] }))));
  window.localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('sidebar drawer on phones', () => {
  it('opens from the menu button and closes on Escape, returning focus to the button', async () => {
    stubScreen(true);
    renderAt('/profile');
    const menu = await screen.findByRole('button', { name: 'Open menu' });
    expect(menu).toHaveAttribute('aria-expanded', 'false');
    expect(document.querySelector('.app-shell')).not.toHaveClass('is-collapsed');

    fireEvent.click(menu);
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true');
    expect(document.querySelector('.app-shell')).toHaveClass('is-drawer-open');
    expect(document.body.style.overflow).toBe('hidden');
    // Full labels, not the icon rail
    expect(within(screen.getByRole('navigation', { name: 'Main navigation' })).getByRole('link', { name: 'Overview' })).toHaveTextContent('Overview');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.querySelector('.app-shell')).not.toHaveClass('is-drawer-open');
    expect(document.body.style.overflow).toBe('');
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveFocus();
  });

  it('closes when the backdrop is tapped', async () => {
    stubScreen(true);
    renderAt('/profile');
    fireEvent.click(await screen.findByRole('button', { name: 'Open menu' }));
    fireEvent.click(document.querySelector('.app-shell-backdrop'));
    expect(document.querySelector('.app-shell')).not.toHaveClass('is-drawer-open');
    expect(document.querySelector('.app-shell-backdrop')).toBeNull();
  });

  it('closes after picking a page', async () => {
    stubScreen(true);
    renderAt('/profile');
    fireEvent.click(await screen.findByRole('button', { name: 'Open menu' }));
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Main navigation' })).getByRole('link', { name: 'Overview' }));
    await waitFor(() => expect(document.querySelector('.app-shell')).not.toHaveClass('is-drawer-open'));
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps the desktop collapse button on wide screens', async () => {
    stubScreen(false);
    renderAt('/profile');
    expect(await screen.findByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open menu' })).toBeNull();
    expect(document.querySelector('.app-shell')).toHaveClass('is-collapsed');
  });
});
