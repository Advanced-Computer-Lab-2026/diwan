import { readSavedPalette, resolvePalette } from './palettes.js';

// Light or dark theme, plus that mode's colour palette (utils/palettes.js). index.html runs the
// same rule before React loads, so a reload never flashes the other theme. Keep THEME_STORAGE_KEY and resolveTheme in step with that script.
export const THEME_STORAGE_KEY = 'diwan:theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

// A saved choice wins; with none, the theme follows the operating system
export function resolveTheme(saved, systemPrefersDark) {
  if (saved === 'light' || saved === 'dark') return saved;
  return systemPrefersDark ? 'dark' : 'light';
}

// Storage can be blocked (private windows, strict settings); the theme then lasts for the visit
export function readSavedTheme() {
  try { return window.localStorage.getItem(THEME_STORAGE_KEY); } catch { return null; }
}

export function saveTheme(theme) {
  try { window.localStorage.setItem(THEME_STORAGE_KEY, theme); } catch { /* keep the in-memory choice */ }
}

export function systemThemeQuery() {
  return typeof window.matchMedia === 'function' ? window.matchMedia(DARK_QUERY) : null;
}

// `paletteId` defaults to the palette saved for this mode
export function applyTheme(theme, paletteId) {
  const palette = paletteId ? resolvePalette(theme, paletteId) : readSavedPalette(theme);
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.palette = palette.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.browserBar);
}
