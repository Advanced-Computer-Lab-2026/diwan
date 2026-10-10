import { apiRequest } from './api-request.js';

export function listUsers({ search = '', role = 'all', status = 'all' } = {}) {
  const params = new URLSearchParams({ role, status });
  if (search.trim()) params.set('search', search.trim());
  return apiRequest(`/users?${params}`);
}

export function updateAccountStatus(userId, isActive) {
  return apiRequest(`/users/${encodeURIComponent(userId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ isActive }),
  });
}
