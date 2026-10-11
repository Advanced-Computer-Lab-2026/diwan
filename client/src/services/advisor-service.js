import { request } from './api.js';

export function listAdvisors() {
  return request('/advisors');
}

export function lookupAdvisor(email) {
  return request(`/advisors/lookup?email=${encodeURIComponent(email)}`);
}

export function addAdvisor(email) {
  return request('/advisors', { method: 'POST', body: { email } });
}

export function removeAdvisor(email) {
  return request(`/advisors/${encodeURIComponent(email)}`, { method: 'DELETE' });
}

export function listAssignments({ search = '', status = 'all' } = {}) {
  const params = new URLSearchParams({ status });
  if (search.trim()) params.set('search', search.trim());
  return request(`/advisors/assignments?${params}`);
}

export function assignAdvisor(studentId, advisorEmail) {
  return request(`/advisors/assignments/${encodeURIComponent(studentId)}`, {
    method: 'PUT',
    body: { advisorEmail },
  });
}

export function getAssignmentHistory(studentId) {
  return request(`/advisors/assignments/${encodeURIComponent(studentId)}/history`);
}

export function getMyAdvisor() {
  return request('/advisors/my-advisor');
}