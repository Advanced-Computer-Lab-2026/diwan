import { useSyncExternalStore } from 'react';

// True while the CSS media query matches, updating live as the window resizes.
// Keep queries in step with the breakpoints in styles/responsive.css.
export const PHONE_QUERY = '(max-width: 850px)';

export function useMediaQuery(query) {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window.matchMedia !== 'function') return () => {};
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => (typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : false),
    () => false,
  );
}
