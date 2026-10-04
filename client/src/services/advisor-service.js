import { request } from './api-client.js';

export function listAdvisors() {
  return request('/advisors?limit=100');
}

export function lookupAdvisor(email) {
  return request(`/advisors/lookup?email=${encodeURIComponent(email)}`);
}

export function addAdvisor(email) {
  return request('/advisors', { method: 'POST', body: JSON.stringify({ email }) });
}

export function removeAdvisor(email) {
  return request(`/advisors/${encodeURIComponent(email)}`, { method: 'DELETE' });
}

export function listAssignments({ search = '', status = 'all' } = {}) {
  const params = new URLSearchParams({ limit: '100', status });
  if (search.trim()) params.set('search', search.trim());
  return request(`/advisors/assignments?${params}`);
}

export function assignAdvisor(studentId, advisorEmail) {
  return request(`/advisors/assignments/${encodeURIComponent(studentId)}`, {
    method: 'PUT',
    body: JSON.stringify({ advisorEmail }),
  });
}

export function getAssignmentHistory(studentId) {
  return request(`/advisors/assignments/${encodeURIComponent(studentId)}/history`);
}

export function getMyAdvisor() {
  return request('/advisors/my-advisor');
}
