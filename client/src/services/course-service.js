import { request } from './api-client.js';

// Empty or "all" filters are left out of the query string, so the API applies no filter for them.
export function listCourses({ search = '', page = 1, limit = 20, ...filters } = {}) {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (search.trim()) params.set('search', search.trim());
  for (const key of ['major', 'semester', 'type', 'season']) {
    if (filters[key] && filters[key] !== 'all') params.set(key, filters[key]);
  }
  return request(`/courses?${params}`);
}

export function getCourse(courseId) {
  return request(`/courses/${encodeURIComponent(courseId)}`);
}

export function createCourse(course) {
  return request('/courses', { method: 'POST', body: JSON.stringify(course) });
}

export function updateCourse(courseId, changes) {
  return request(`/courses/${encodeURIComponent(courseId)}`, { method: 'PATCH', body: JSON.stringify(changes) });
}

export function deleteCourse(courseId) {
  return request(`/courses/${encodeURIComponent(courseId)}`, { method: 'DELETE' });
}
