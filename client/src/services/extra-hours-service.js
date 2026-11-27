import { request } from './api.js';

// The first argument is the logged-in user, because useResource passes it to every service
// function. It isn't used: the backend works out who you are itself.

// Drops empty filters so the URL only carries what the user chose
const toQuery = (filters) => new URLSearchParams(
  Object.entries(filters).filter(([, value]) => value !== '' && value != null),
);

// Req 95
export function getMyExtraHoursRequests(user, options) {
  return request('/extra-hours-requests/me', options);
}

// Req 83
export function getExtraHoursOptions(user, studentId, options) {
  return request(`/extra-hours-requests/options/${encodeURIComponent(studentId)}`, options);
}

// Req 83
export function createExtraHoursRequest(user, body) {
  return request('/extra-hours-requests', { method: 'POST', body });
}

// Req 84-86
export function listExtraHoursRequests(user, filters, options) {
  return request(`/extra-hours-requests?${toQuery(filters)}`, options);
}

// Req 84, 95
export function getExtraHoursRequest(user, requestId, options) {
  return request(`/extra-hours-requests/${encodeURIComponent(requestId)}`, options);
}

// Req 87
export function decideExtraHoursRequest(user, requestId, body) {
  return request(`/extra-hours-requests/${encodeURIComponent(requestId)}/decision`, { method: 'PATCH', body });
}

// Req 96
export function withdrawExtraHoursRequest(user, requestId) {
  return request(`/extra-hours-requests/${encodeURIComponent(requestId)}/withdraw`, { method: 'PATCH' });
}
