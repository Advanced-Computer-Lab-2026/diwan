import { apiRequest } from './api-request.js';

export function listAdvisors() {
  return apiRequest('/advisors');
}

export function lookupAdvisor(email) {
  return apiRequest(`/advisors/lookup?email=${encodeURIComponent(email)}`);
}

export function addAdvisor(email) {
  return apiRequest('/advisors', { method: 'POST', body: JSON.stringify({ email }) });
}

export function removeAdvisor(email) {
  return apiRequest(`/advisors/${encodeURIComponent(email)}`, { method: 'DELETE' });
}

export function listAssignments({ search = '', status = 'all' } = {}) {
  const params = new URLSearchParams({ status });
  if (search.trim()) params.set('search', search.trim());
  return apiRequest(`/advisors/assignments?${params}`);
}

export function assignAdvisor(studentId, advisorEmail) {
  return apiRequest(`/advisors/assignments/${encodeURIComponent(studentId)}`, {
    method: 'PUT',
    body: JSON.stringify({ advisorEmail }),
  });
}

export function getAssignmentHistory(studentId) {
  return apiRequest(`/advisors/assignments/${encodeURIComponent(studentId)}/history`);
}

export function getMyAdvisor() {
  return apiRequest('/advisors/my-advisor');
}
