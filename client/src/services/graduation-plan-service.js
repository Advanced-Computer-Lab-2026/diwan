import { request } from './api.js';

// The first argument is the logged-in user, because useResource passes it to every service
// function. It isn't used: the backend works out who you are itself.

// Drops empty filters so the URL only carries what the user chose
const toQuery = (filters) => new URLSearchParams(
  Object.entries(filters).filter(([, value]) => value !== '' && value != null),
);

// Req 103: what the Advisor's planner shows for one student
export function getGraduationPlanOptions(user, studentId, options) {
  return request(`/graduation-plans/options/${encodeURIComponent(studentId)}`, options);
}

// Req 103, 106: a new plan is saved as a private draft
export function createGraduationPlan(user, body) {
  return request('/graduation-plans', { method: 'POST', body });
}

// Req 104
export function updateGraduationPlan(user, planId, body) {
  return request(`/graduation-plans/${encodeURIComponent(planId)}`, { method: 'PATCH', body });
}

// Req 105
export function deleteGraduationPlan(user, planId) {
  return request(`/graduation-plans/${encodeURIComponent(planId)}`, { method: 'DELETE' });
}

// Req 107
export function submitGraduationPlan(user, planId) {
  return request(`/graduation-plans/${encodeURIComponent(planId)}/submit`, { method: 'PATCH' });
}

// Req 110-112
export function listGraduationPlans(user, filters, options) {
  return request(`/graduation-plans?${toQuery(filters)}`, options);
}

// Req 110
export function getGraduationPlan(user, planId, options) {
  return request(`/graduation-plans/${encodeURIComponent(planId)}`, options);
}

// Req 113
export function decideGraduationPlan(user, planId, body) {
  return request(`/graduation-plans/${encodeURIComponent(planId)}/decision`, { method: 'PATCH', body });
}

// Req 114
export function getMyGraduationPlan(user, options) {
  return request('/graduation-plans/me', options);
}
