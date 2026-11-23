import { request } from './api.js';

export function getWorkflowDashboard(user, filters, options) {
  const query = new URLSearchParams();
  // Req 122: the term to show; the server opens on the running term when it is left out
  if (filters.termId) query.set('termId', filters.termId);
  if (filters.q) query.set('q', filters.q);
  if (filters.status) query.set('status', filters.status);
  if (filters.requestType) query.set('requestType', filters.requestType);
  if (filters.page) query.set('page', String(filters.page));
  return request(`/workflow-dashboard${query.size ? `?${query}` : ''}`, options);
}
