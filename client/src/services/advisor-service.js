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
