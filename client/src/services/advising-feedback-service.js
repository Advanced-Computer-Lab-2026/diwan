import { request } from './api.js';

// The first argument is the logged-in user, because useResource passes it to every service
// function. It isn't used: the backend works out who you are itself.

// Drops empty filters so the URL only carries what the user chose
const toQuery = (filters) => new URLSearchParams(
  Object.entries(filters).filter(([, value]) => value !== '' && value != null),
);

// Sprint 3: the advising student's processed terms and their ratings
export function getMyAdvisingFeedback(user, options) {
  return request('/advising-feedback/me', options);
}

export function createAdvisingFeedback(user, body) {
  return request('/advising-feedback/me', { method: 'POST', body });
}

export function updateAdvisingFeedback(user, feedbackId, body) {
  return request(`/advising-feedback/me/${encodeURIComponent(feedbackId)}`, { method: 'PATCH', body });
}

// Sprint 3: the advisor's own anonymous feedback
export function getReceivedAdvisingFeedback(user, options) {
  return request('/advising-feedback/received', options);
}

// Sprint 3: the Coordinator's per-advisor averages and one advisor's comments
export function listAdvisingFeedback(user, filters, options) {
  return request(`/advising-feedback?${toQuery(filters)}`, options);
}

export function getAdvisorFeedback(user, advisorId, filters, options) {
  return request(`/advising-feedback/advisors/${encodeURIComponent(advisorId)}?${toQuery(filters)}`, options);
}
