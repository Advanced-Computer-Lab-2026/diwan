import { createContext, useContext, useEffect, useState } from 'react';
import * as authService from '../services/auth-service.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const [sessionMessage, setSessionMessage] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    authService.getMyProfile(null, { signal: controller.signal, expireSession: false }).then(
      (account) => { setUser(account); setStatus('success'); setError(null); },
      (failure) => {
        if (failure.name === 'AbortError') return;
        setUser(null);
        if ([401, 403].includes(failure.status)) {
          setStatus('success');
          if (failure.status === 403) setSessionMessage(failure.message);
        } else { setStatus('error'); setError(failure); }
      },
    );
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    function expire() {
      setUser(null);
      setSessionMessage('Your session has expired. Please sign in again.');
    }
    window.addEventListener('diwan:session-expired', expire);
    return () => window.removeEventListener('diwan:session-expired', expire);
  }, []);

  async function login(email, password) {
    const account = await authService.login(email, password);
    setUser(account);
    setSessionMessage('');
    return account;
  }

  async function logout() {
    setStatus('loading');
    try { await authService.logout(); setSessionMessage(''); }
    catch { setSessionMessage('Signed out locally, but the server could not confirm logout. Retry signing out before leaving this shared device.'); }
    finally { setUser(null); setStatus('success'); }
  }

  function retry() { setStatus('loading'); setAttempt((current) => current + 1); }

  return <AuthContext.Provider value={{ user, status, error, sessionMessage, login, logout, retry }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
