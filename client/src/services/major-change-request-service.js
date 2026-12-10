import { request } from './api.js';

// The first argument is the logged-in user, because useResource passes it to every service
// function. It isn't used: the backend works out who you are itself.

// Drops empty filters so the URL only carries what the user chose
const toQuery = (filters) => new URLSearchParams(
  Object.entries(filters).filter(([, value]) => value !== '' && value != null),
);

// Sprint 3: the student's major comparison and own requests
export function getMyMajorChangeRequests(user, options) {
  return request('/major-change-requests/me', options);
}

// Sprint 3: send a request
export function createMajorChangeRequest(user, body) {
  return request('/major-change-requests/me', { method: 'POST', body });
}

// Sprint 3: withdraw a pending request
export function withdrawMajorChangeRequest(user, requestId) {
  return request(`/major-change-requests/me/${encodeURIComponent(requestId)}/withdraw`, { method: 'PATCH' });
}

// Sprint 3: the Coordinator's list
export function listMajorChangeRequests(user, filters, options) {
  return request(`/major-change-requests?${toQuery(filters)}`, options);
}

// Sprint 3: one request, with its comparison
export function getMajorChangeRequest(user, requestId, options) {
  return request(`/major-change-requests/${encodeURIComponent(requestId)}`, options);
}

// Sprint 3: approve or reject with a note
export function decideMajorChangeRequest(user, requestId, body) {
  return request(`/major-change-requests/${encodeURIComponent(requestId)}/decision`, { method: 'PATCH', body });
}
