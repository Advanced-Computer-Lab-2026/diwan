import { request } from './api.js';
import { requestWithDetails } from './request-with-details.js';

export function listTerms(options) {
  return request('/terms', options);
}

export function getTerm(termId) {
  return request(`/terms/${encodeURIComponent(termId)}`);
}

export function createTerm(term) {
  return requestWithDetails('/terms', { method: 'POST', body: term });
}

export function updateTerm(termId, changes) {
  return requestWithDetails(`/terms/${encodeURIComponent(termId)}`, { method: 'PATCH', body: changes });
}
