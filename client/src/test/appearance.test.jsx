import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';
import { THEME_STORAGE_KEY } from '../utils/theme.js';
import { PALETTE_STORAGE_PREFIX } from '../utils/palettes.js';

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
const admin = { _id: 'admin-id', role: 'admin', fullName: 'Mona Admin', email: 'mona@guc.edu.eg' };
const root = document.documentElement;

function renderProfile() {
  render(<MemoryRouter initialEntries={['/profile']}><AuthProvider><App /></AuthProvider></MemoryRouter>);
  return screen.findByRole('region', { name: 'Appearance' });
}

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('fetch', vi.fn(async (path) => {
    if (path === '/api/auth/me') return response({ user: admin });
    return response({ notifications: [] });
  }));
  window.localStorage.clear();
  delete root.dataset.theme;
  delete root.dataset.palette;
});
afterEach(() => vi.unstubAllGlobals());

describe('appearance panel on the profile page', () => {
  it('starts on the default palettes', async () => {
    const panel = await renderProfile();
    expect(within(panel).getByRole('button', { name: 'Diwan light palette' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(panel).getByRole('button', { name: 'Midnight dark palette' })).toHaveAttribute('aria-pressed', 'true');
    expect(root.dataset.palette).toBe('diwan');
  });

  it('applies and remembers a light palette without pinning the mode', async () => {
    const panel = await renderProfile();
    fireEvent.click(within(panel).getByRole('button', { name: 'Sage light palette' }));
    expect(root.dataset.theme).toBe('light');
    expect(root.dataset.palette).toBe('sage');
    expect(window.localStorage.getItem(`${PALETTE_STORAGE_PREFIX}light`)).toBe('sage');
    // Still following the operating system: picking a palette of the current mode saves no mode
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(within(panel).getByRole('button', { name: 'Sage light palette' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(panel).getByRole('button', { name: 'Diwan light palette' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('switches to dark mode when a dark palette is picked, and the top-bar toggle agrees', async () => {
    const panel = await renderProfile();
    fireEvent.click(within(panel).getByRole('button', { name: 'Plum dark palette' }));
    expect(root.dataset.theme).toBe('dark');
    expect(root.dataset.palette).toBe('plum');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(screen.getByRole('button', { name: 'Dark mode' })).toHaveAttribute('aria-pressed', 'true');

    // The toggle brings back the light palette, then returns to Plum
    fireEvent.click(screen.getByRole('button', { name: 'Dark mode' }));
    expect(root.dataset.theme).toBe('light');
    expect(root.dataset.palette).toBe('diwan');
    fireEvent.click(screen.getByRole('button', { name: 'Dark mode' }));
    expect(root.dataset.palette).toBe('plum');
  });

  it('starts from saved palettes and ignores a palette from the wrong mode', async () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    window.localStorage.setItem(`${PALETTE_STORAGE_PREFIX}dark`, 'lavender');
    window.localStorage.setItem(`${PALETTE_STORAGE_PREFIX}light`, 'lavender');
    const panel = await renderProfile();
    expect(root.dataset.palette).toBe('midnight');
    expect(within(panel).getByRole('button', { name: 'Lavender light palette' })).toHaveAttribute('aria-pressed', 'true');
  });
});
