import { request } from './api.js';
import { requestWithDetails } from './request-with-details.js';

// The first argument is the logged-in user, because useResource passes it to every service
// function. It isn't used: the backend works out who you are itself.

// Drops empty filters so the URL only carries what the user chose
const toQuery = (filters) => new URLSearchParams(
  Object.entries(filters).filter(([, value]) => value !== '' && value != null),
);

// Sprint 3: the Administrator's instructor list
export function listInstructors(user, filters, options) {
  return request(`/instructors?${toQuery(filters)}`, options);
}

export function getInstructor(user, instructorId, options) {
  return request(`/instructors/${encodeURIComponent(instructorId)}`, options);
}

// Field errors (a taken email) come back in `details`
export function createInstructor(user, body) {
  return requestWithDetails('/instructors', { method: 'POST', body });
}

export function updateInstructor(user, instructorId, body) {
  return requestWithDetails(`/instructors/${encodeURIComponent(instructorId)}`, { method: 'PATCH', body });
}
