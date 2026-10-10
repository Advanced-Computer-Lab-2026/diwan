import { request } from './api.js';

// The first argument is the logged-in user, because the team's useResource hook passes it
// to every service function. It isn't used: the backend works out who you are from the login cookie.

// Reqs 31-33: the logged-in student's own schedule
export function getMySchedule(user, { signal } = {}) {
  return request('/schedules/me', { signal });
}

// Req 31: Advisors, Coordinators and Administrators open a student's schedule
export function getStudentSchedule(user, studentId, { signal } = {}) {
  return request(`/schedules/students/${encodeURIComponent(studentId)}`, { signal });
}

// The sidebar login is still the demo workspace, so the schedule page signs in to the database itself
export function signInToDatabase(email, password) {
  return request('/auth/login', { method: 'POST', body: { email, password }, expireSession: false });
}
