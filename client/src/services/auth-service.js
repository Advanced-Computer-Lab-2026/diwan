import { apiRequest } from './api.js';

// The server's roles are admin, coordinator, advisor and student (Normal or Advising).
// The pages use these finer role names, so the student type is folded into the role.
export function toClientUser(serverUser) {
  const role = serverUser.role === 'admin' ? 'administrator'
    : serverUser.role === 'student' ? (serverUser.studentType === 'Advising' ? 'advising-student' : 'normal-student')
      : serverUser.role;
  return { ...serverUser, id: serverUser._id, role };
}

// POST /api/auth/login: the server sets the login cookie and returns the account.
export async function login(email, password) {
  const { user } = await apiRequest('/api/auth/login', { method: 'POST', body: { email, password } });
  return toClientUser(user);
}

// POST /api/auth/logout: clears the login cookie.
export const logout = () => apiRequest('/api/auth/logout', { method: 'POST' });
