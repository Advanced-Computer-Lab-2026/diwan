import { useEffect, useState } from 'react';
import { useAuth } from '../context/auth-context.jsx';

export function useResource(method, args = []) {
  const { user } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const argsKey = JSON.stringify(args);
  const key = `${method.name}:${user?.id}:${attempt}:${argsKey}`;

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    method(user, ...JSON.parse(argsKey), { signal: controller.signal }).then(
      (data) => { if (active) setResult({ key, data, status: 'success', error: null }); },
      (error) => {
        if (active && error.name !== 'AbortError') setResult({ key, data: null, status: 'error', error });
      },
    );
    return () => { active = false; controller.abort(); };
  }, [method, user, argsKey, key]);

  function retry() {
    setAttempt((current) => current + 1);
  }

  // A new request must never render the previous student's or year's record.
  return {
    ...(result?.key === key ? result : { data: null, status: 'loading', error: null }),
    retry,
  };
}
