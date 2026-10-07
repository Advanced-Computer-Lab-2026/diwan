import { request } from './api-client.js';

export function listTerms() {
  return request('/terms');
}

export function getTerm(termId) {
  return request(`/terms/${encodeURIComponent(termId)}`);
}

export function createTerm(term) {
  return request('/terms', { method: 'POST', body: JSON.stringify(term) });
}

export function updateTerm(termId, changes) {
  return request(`/terms/${encodeURIComponent(termId)}`, { method: 'PATCH', body: JSON.stringify(changes) });
}
