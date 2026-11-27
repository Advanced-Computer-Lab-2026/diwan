import { createContext, useContext, useEffect } from 'react';

// The page's PageHeading tells the app shell its title and back link, so the top-bar
// breadcrumb shows the same trail as the back link.
export const PageHeadingContext = createContext(null);

export function usePageHeadingRegistration({ title, backTo, backLabel }) {
  const register = useContext(PageHeadingContext);
  const text = typeof title === 'string' ? title : null;
  useEffect(() => {
    if (!register) return undefined;
    register({ title: text, backTo: backTo ?? null, backLabel: backLabel ?? null });
    return () => register(null);
  }, [register, text, backTo, backLabel]);
}
