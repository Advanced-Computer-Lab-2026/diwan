import { createContext, useContext, useEffect, useRef, useState } from 'react';
import * as authService from '../services/auth-service.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const [sessionMessage, setSessionMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const revision = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const currentRevision = revision.current;
    authService.getMyProfile(null, { signal: controller.signal, expireSession: false }).then(
      (account) => { if (currentRevision === revision.current) { setUser(account); setStatus('success'); setError(null); } },
      (failure) => {
        if (failure.name === 'AbortError' || currentRevision !== revision.current) return;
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
      revision.current += 1;
      setUser(null);
      setStatus('success');
      setError(null);
      setSessionMessage('Your session has expired. Please sign in again.');
    }
    window.addEventListener('diwan:session-expired', expire);
    return () => window.removeEventListener('diwan:session-expired', expire);
  }, []);

  async function login(email, password) {
    const currentRevision = ++revision.current;
    let account;
    try { account = await authService.login(email, password); }
    catch (failure) {
      if (currentRevision !== revision.current) throw new DOMException('Sign-in was superseded by a newer session action.', 'AbortError');
      throw failure;
    }
    if (currentRevision !== revision.current) throw new DOMException('Sign-in was superseded by a newer session action.', 'AbortError');
    setUser(account);
    setStatus('success');
    setError(null);
    setSessionMessage('');
    return account;
  }

  async function logout() {
    const currentRevision = ++revision.current;
    setUser(null);
    setStatus('loading');
    setError(null);
    try { await authService.logout(); if (currentRevision === revision.current) setSessionMessage(''); }
    catch { if (currentRevision === revision.current) setSessionMessage('Signed out locally, but the server could not confirm logout. Retry signing out before leaving this shared device.'); }
    finally { if (currentRevision === revision.current) setStatus('success'); }
  }

  function retry() { revision.current += 1; setStatus('loading'); setAttempt((current) => current + 1); }

  function clearSession() {
    revision.current += 1;
    setUser(null); setStatus('success'); setError(null); setSessionMessage('');
  }

  return <AuthContext.Provider value={{ user, status, error, sessionMessage, login, logout, retry, clearSession }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
