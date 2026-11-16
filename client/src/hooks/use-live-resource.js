import { useEffect, useRef } from 'react';
import { useResource } from './use-resource.js';

// useResource that keeps showing the last loaded data while a refresh runs, and refreshes when the
// person comes back to the browser tab, so data another person changed meanwhile never stays on screen
export function useLiveResource(method, args = []) {
  const resource = useResource(method, args);
  const last = useRef(null);
  if (resource.status === 'success') last.current = resource.data;
  const { retry } = resource;
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') retry(); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [retry]);
  if (resource.status === 'loading' && last.current) return { ...resource, status: 'success', data: last.current };
  return resource;
}
