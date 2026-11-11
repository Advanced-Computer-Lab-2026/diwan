import { request } from './api.js';

// The first argument is the logged-in user, because useResource passes it to every service
// function. It isn't used: the backend works out who you are itself.

// Drops empty filters so the URL only carries what the user chose
const toQuery = (filters) => new URLSearchParams(
  Object.entries(filters).filter(([, value]) => value !== '' && value != null),
);

// Req 64
export function createMandatoryCourseRemoval(user, body) {
  return request('/mandatory-course-removals', { method: 'POST', body });
}

// Req 65-67
export function listMandatoryCourseRemovals(user, filters, options) {
  return request(`/mandatory-course-removals?${toQuery(filters)}`, options);
}

// Req 68
export function getMandatoryCourseRemoval(user, removalId, options) {
  return request(`/mandatory-course-removals/${encodeURIComponent(removalId)}`, options);
}

// Req 69
export function decideMandatoryCourseRemoval(user, removalId, body) {
  return request(`/mandatory-course-removals/${encodeURIComponent(removalId)}/decision`, { method: 'PATCH', body });
}
