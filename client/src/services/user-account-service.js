import { request } from './api-client.js';

export function listUsers({ search = '', role = 'all', status = 'all' } = {}) {
  const params = new URLSearchParams({ limit: '100', role, status });
  if (search.trim()) params.set('search', search.trim());
  return request(`/users?${params}`);
}

export function updateAccountStatus(userId, isActive) {
  return request(`/users/${encodeURIComponent(userId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ isActive }),
  });
}
