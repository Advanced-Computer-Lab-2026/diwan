import { request } from './api-client.js';

export function listAdvisors() {
  return request('/advising-students/advisors');
}

export function list({ q = '', advisor = '', major = '', advisingReason = '', status = '', requestType = '', page = 1, limit = 20 } = {}) {
  const values = { q, advisor, major, advisingReason, status, requestType, page, limit };
  const params = new URLSearchParams();

  Object.entries(values).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined && value !== 'all') {
      params.set(key, String(value));
    }
  });

  const query = params.toString();
  return request(`/advising-students${query ? `?${query}` : ''}`);
}

export function getById(studentId) {
  return request(`/advising-students/${encodeURIComponent(studentId)}`);
}
