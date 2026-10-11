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
