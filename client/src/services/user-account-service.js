import { request } from './api.js';

export function listUsers({ search = '', role = 'all', status = 'all' } = {}) {
  const params = new URLSearchParams({ role, status });
  if (search.trim()) params.set('search', search.trim());
  return request(`/users?${params}`);
}

export function updateAccountStatus(userId, isActive) {
  return request(`/users/${encodeURIComponent(userId)}/status`, {
    method: 'PATCH',
    body: { isActive },
  });
}