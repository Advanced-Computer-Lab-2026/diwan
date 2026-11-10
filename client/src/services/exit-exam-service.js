import { request } from './api.js';

// The first argument is the logged-in user, because useResource passes it to every service
// function. It isn't used: the backend works out who you are itself.

// Req 108: what the Advisor's form shows for one student
export function getExitExamOptions(user, studentId, options) {
  return request(`/exit-exam-requests/options/${encodeURIComponent(studentId)}`, options);
}

// Req 108: send the request
export function createExitExamRequest(user, body) {
  return request('/exit-exam-requests', { method: 'POST', body });
}