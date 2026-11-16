import { request } from './api.js';

// The first argument is the logged-in user, because useResource passes it to every service
// function. It isn't used: the backend works out who you are itself.

// Req 62
export function getAdvisingSchedule(user, studentId, options) {
  return request(`/advising-schedules/${encodeURIComponent(studentId)}`, options);
}

// Req 62
export function createAdvisingSchedule(user, studentId) {
  return request('/advising-schedules', { method: 'POST', body: { studentId } });
}

// Req 63
export function updateMandatoryCourses(user, studentId, courseIds) {
  return request(`/advising-schedules/${encodeURIComponent(studentId)}/mandatory-courses`, { method: 'PATCH', body: { courseIds } });
}
