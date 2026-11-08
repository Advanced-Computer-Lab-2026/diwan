import { request } from './api.js';

// Req 40: the server derives student identity, term and request status.
export function createSlotChangeRequest(user, body) {
  return request('/slot-change-requests/me', { method: 'POST', body });
}
