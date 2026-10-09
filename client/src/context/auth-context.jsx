import { createContext, useContext, useState } from 'react';
import { login as serverLogin, logout as serverLogout } from '../services/auth-service.js';

const AuthContext = createContext(null);
// The login cookie is httpOnly, so the account returned at login is kept here to survive a reload.
// The server still checks the cookie on every request.
const sessionKey = 'diwan-user';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(sessionKey)); }
    catch { return null; }
  });

  async function login(email, password) {
    const account = await serverLogin(email, password);
    try { sessionStorage.setItem(sessionKey, JSON.stringify(account)); }
    catch { /* The session still works in memory when browser storage is disabled. */ }
    setUser(account);
    return account;
  }

  function logout() {
    serverLogout().catch(() => { /* The cookie expires on its own if the server cannot be reached. */ });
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
