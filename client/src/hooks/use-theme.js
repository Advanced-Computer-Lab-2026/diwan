import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { applyTheme, readSavedTheme, resolveTheme, saveTheme, systemThemeQuery } from '../utils/theme.js';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const REVEAL_DURATION_MS = 750;

// Where the reveal starts (the toggle's centre, else the top-right corner) and the radius that
// reaches the farthest corner of the window, so the sweep ends exactly at the bottom-left
function revealCircle(origin) {
  const box = origin?.getBoundingClientRect?.();
  const x = box ? box.left + box.width / 2 : window.innerWidth;
  const y = box ? box.top + box.height / 2 : 0;
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  return { x, y, radius };
}

// The current theme and a toggle. Until the user picks one, it follows the operating system live.
export function useTheme() {
  const [saved, setSaved] = useState(readSavedTheme);
  const [systemDark, setSystemDark] = useState(() => Boolean(systemThemeQuery()?.matches));
  const theme = resolveTheme(saved, systemDark);

  useEffect(() => { applyTheme(theme); }, [theme]);

  useEffect(() => {
    const query = systemThemeQuery();
    if (!query) return undefined;
    const update = (event) => setSystemDark(event.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  // `origin` is the element the reveal grows from (the toggle button)
  function toggleTheme(origin) {
    const next = theme === 'dark' ? 'light' : 'dark';
    const commit = () => {
      applyTheme(next);
      saveTheme(next);
      flushSync(() => setSaved(next));
    };
    const reducedMotion = typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION_QUERY).matches;
    if (typeof document.startViewTransition !== 'function' || reducedMotion) {
      commit();
      return;
    }
    // The new theme spreads out of the toggle as a growing circle over the old one (theme.css)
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

  return { theme, toggleTheme };
}
