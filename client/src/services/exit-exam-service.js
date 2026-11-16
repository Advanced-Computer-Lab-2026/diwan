import { request } from './api.js';

// The first argument is the logged-in user, because useResource passes it to every service
// function. It isn't used: the backend works out who you are itself.

// Drops empty filters so the URL only carries what the user chose
const toQuery = (filters) => new URLSearchParams(
  Object.entries(filters).filter(([, value]) => value !== '' && value != null),
);

// Req 108: what the Advisor's form shows for one student
export function getExitExamOptions(user, studentId, options) {
  return request(`/exit-exam-requests/options/${encodeURIComponent(studentId)}`, options);
}

// Req 108: send the request
export function createExitExamRequest(user, body) {
  return request('/exit-exam-requests', { method: 'POST', body });
}

// Req 109: the Coordinator's list
export function listExitExamRequests(user, filters, options) {
  return request(`/exit-exam-requests?${toQuery(filters)}`, options);
}

// Req 109: one request
export function getExitExamRequest(user, requestId, options) {
  return request(`/exit-exam-requests/${encodeURIComponent(requestId)}`, options);
}

// Req 109: approve or reject with a note
export function decideExitExamRequest(user, requestId, body) {
  return request(`/exit-exam-requests/${encodeURIComponent(requestId)}/decision`, { method: 'PATCH', body });
}

// Req 115: the logged-in advising student's own requests
export function getMyExitExamRequests(user, options) {
  return request('/exit-exam-requests/me', options);
}
