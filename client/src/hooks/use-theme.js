import { useEffect, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { applyTheme, readSavedTheme, resolveTheme, saveTheme, systemThemeQuery } from '../utils/theme.js';
import { readSavedPalettes, savePalette } from '../utils/palettes.js';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const REVEAL_DURATION_MS = 750;
// Every useTheme() (top-bar toggle, profile appearance panel) re-reads storage on this event, so they agree
const APPEARANCE_EVENT = 'diwan:appearance-change';

// Where the reveal starts (the toggle's centre, else the top-right corner) and the radius that
// reaches the farthest corner of the window, so the sweep ends exactly at the bottom-left
function revealCircle(origin) {
  const box = origin?.getBoundingClientRect?.();
  const x = box ? box.left + box.width / 2 : window.innerWidth;
  const y = box ? box.top + box.height / 2 : 0;
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  return { x, y, radius };
}

// Runs `commit` (which changes the page's colours) as a circle growing out of `origin` (theme.css)
function revealFrom(origin, commit) {
  const reducedMotion = typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION_QUERY).matches;
  if (typeof document.startViewTransition !== 'function' || reducedMotion) {
    commit();
    return;
  }
  const root = document.documentElement;
  const { x, y, radius } = revealCircle(origin);
  root.dataset.themeReveal = '';
  const transition = document.startViewTransition(commit);
  transition.ready.then(() => {
    if (typeof root.animate !== 'function') return;
    root.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: REVEAL_DURATION_MS, easing: 'cubic-bezier(.65, 0, .35, 1)', pseudoElement: '::view-transition-new(root)' },
    );
  }).catch(() => { /* skipped transition: the theme is already applied */ });
  transition.finished.finally(() => { delete root.dataset.themeReveal; });
}

// The current theme, each mode's palette, a toggle, and a palette picker. Until the user picks a
// mode, it follows the operating system live.
export function useTheme() {
  const [saved, setSaved] = useState(readSavedTheme);
  const [palettes, setPalettes] = useState(readSavedPalettes);
  const [systemDark, setSystemDark] = useState(() => Boolean(systemThemeQuery()?.matches));
  const theme = resolveTheme(saved, systemDark);

  // A layout effect, so the colours are on the page before the browser paints this render
  useLayoutEffect(() => { applyTheme(theme, palettes[theme]); }, [theme, palettes]);

  useEffect(() => {
    const query = systemThemeQuery();
    if (!query) return undefined;
    const update = (event) => setSystemDark(event.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  // Subscribed during commit (layout effect), so a click right after the first render is not missed
  useLayoutEffect(() => {
    const sync = () => { setSaved(readSavedTheme()); setPalettes(readSavedPalettes()); };
    window.addEventListener(APPEARANCE_EVENT, sync);
    return () => window.removeEventListener(APPEARANCE_EVENT, sync);
  }, []);

  // Shows `mode` with its palette. A mode other than the current one is saved as the user's choice;
  // the current mode is not, so a user still following the operating system keeps following it.
  function show(mode, origin, beforeApply) {
    revealFrom(origin, () => {
      beforeApply?.();
      if (mode !== theme) saveTheme(mode);
      applyTheme(mode);
      flushSync(() => {
        if (mode !== theme) setSaved(mode);
        setPalettes(readSavedPalettes());
        window.dispatchEvent(new Event(APPEARANCE_EVENT));
      });
    });
  }

  // `origin` is the element the reveal grows from (the toggle button)
  function toggleTheme(origin) {
    show(theme === 'dark' ? 'light' : 'dark', origin);
  }

  // Picking a palette of the other mode also switches to that mode, so the choice is visible at once
  function choosePalette(mode, id, origin) {
    if (mode === theme && palettes[mode] === id) return;
    show(mode, origin, () => savePalette(mode, id));
  }

  return { theme, palettes, toggleTheme, choosePalette };
}
