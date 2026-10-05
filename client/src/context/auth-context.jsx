import { createContext, useContext, useState } from 'react';
import { getSessionUser, login as demoLogin } from '../services/demo-service.js';

const AuthContext = createContext(null);
const sessionKey = 'diwan-demo-user';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try { return getSessionUser(sessionStorage.getItem(sessionKey)); }
    catch { return null; }
  });

  async function login(email, password) {
    const account = await demoLogin(email, password);
    try { sessionStorage.setItem(sessionKey, account.id); }
    catch { /* The demo can still run in memory when browser storage is disabled. */ }
    setUser(account);
    return account;
  }

  function logout() {
    try { sessionStorage.removeItem(sessionKey); }
    catch { /* Storage may be disabled by the browser. */ }
    setUser(null);
  }

  return <AuthContext.Provider value={{ user, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
