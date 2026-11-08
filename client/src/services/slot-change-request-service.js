import { request } from './api.js';

// Req 40: the server derives student identity, term and request status.
export function createSlotChangeRequest(user, body) {
  return request('/slot-change-requests/me', { method: 'POST', body });
}

// Req 41
export function getMySlotChangeRequests(user, options) {
  return request('/slot-change-requests/me', options);
}

// Req 42
export function withdrawSlotChangeRequest(user, requestId) {
  return request(`/slot-change-requests/me/${encodeURIComponent(requestId)}/withdraw`, { method: 'PATCH' });
}

const toQuery = (filters) => new URLSearchParams(
  Object.entries(filters).filter(([, value]) => value !== '' && value != null),
);

// Reqs 43-45
export function listSlotChangeRequests(user, filters, options) {
  return request(`/slot-change-requests?${toQuery(filters)}`, options);
}

// Reqs 46-47
export function getSlotChangeRequest(user, requestId, options) {
  return request(`/slot-change-requests/${encodeURIComponent(requestId)}`, options);
}

// Req 48
export function decideSlotChangeRequest(user, requestId, body) {
  return request(`/slot-change-requests/${encodeURIComponent(requestId)}/decision`, { method: 'PATCH', body });
}
