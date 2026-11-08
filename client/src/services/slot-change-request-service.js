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
