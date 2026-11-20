import { request } from './api.js';

// The first argument is the logged-in user, because the team's useResource hook passes it
// to every service function. It isn't used: the backend works out who you are itself.

// Req 34: the groups (Group 1 · Tutorial 8) the logged-in normal student can swap into, each with its weekly schedule
export function getEligibleSwapGroups(user, options) {
  return request('/swaps/eligible-groups', options);
}

// Req 38: the student's submitted requests and the ones they completed
export function getMySwapRequests(user, options) {
  return request('/swaps/me', options);
}

// Req 35: the student chooses only the desired groups; the server fills in their current group
export function createSwapRequest(user, body) {
  return request('/swaps/me', { method: 'POST', body });
}

// Req 39
export function withdrawSwapRequest(user, requestId) {
  return request(`/swaps/me/${encodeURIComponent(requestId)}/withdraw`, { method: 'PATCH' });
}

// Req 36: other students' open requests this student can complete
export function listOpenSwapRequests(user, options) {
  return request('/swaps/open', options);
}

// Req 37
export function completeSwapRequest(user, requestId) {
  return request(`/swaps/${encodeURIComponent(requestId)}/complete`, { method: 'PATCH' });
}
