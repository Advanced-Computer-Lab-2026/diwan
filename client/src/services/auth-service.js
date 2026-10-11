import { ApiError, request } from './api.js';

export function normalizeUser(raw) {
  const role = raw?.role === 'admin' ? 'administrator'
    : raw?.role === 'student' ? (raw.studentType === 'Advising' ? 'advising-student' : raw.studentType === 'Normal' ? 'normal-student' : null)
      : ['advisor', 'coordinator'].includes(raw?.role) ? raw.role : null;
  if (!role || typeof raw.fullName !== 'string' || typeof raw.email !== 'string' || !(raw.id || raw._id)) {
    throw new ApiError('The server returned an invalid account.', 502);
  }
  return {
    ...raw,
    id: raw.id ?? raw._id,
    backendRole: raw.role,
    role,
    major: raw.major ?? null,
    gpa: typeof raw.gpa === 'number' && Number.isFinite(raw.gpa) ? raw.gpa : null,
    academicStanding: raw.academicStanding ?? 'Not available',
    // Preserve advisorId so an unresolved reference is not treated as unassigned.
    advisor: raw.advisor?.fullName ? raw.advisor : null,
  };
}

export async function getMyProfile(_user, options = {}) {
  const { user } = await request('/auth/me', options);
  return normalizeUser(user);
}

export async function login(email, password) {
  const { user } = await request('/auth/login', { method: 'POST', body: { email, password }, expireSession: false });
  return normalizeUser(user);
}

export function logout() {
  return request('/auth/logout', { method: 'POST', expireSession: false });
}

export async function forgotPassword(email) {
  const response = await fetch('/api/auth/forgot-password', {
    method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new ApiError(data?.message || 'The reset request could not be sent. Please try again.', response.status);
    const header = response.headers?.get('Retry-After');
    const seconds = Number(data?.retryAfterSeconds ?? header);
    error.retryAfterSeconds = Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 60;
    throw error;
  }
  if (!data) throw new ApiError('The server returned an invalid response.', 502);
  return data;
}

export function resetPassword(email, otp, newPassword) {
  return request('/auth/reset-password', { method: 'POST', body: { email, otp, newPassword }, expireSession: false });
}
