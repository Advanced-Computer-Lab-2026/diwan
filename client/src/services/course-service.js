import { request } from './api.js';
import { requestWithDetails } from './request-with-details.js';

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
  return requestWithDetails('/courses', { method: 'POST', body: course });
}

export function updateCourse(courseId, changes) {
  return requestWithDetails(`/courses/${encodeURIComponent(courseId)}`, { method: 'PATCH', body: changes });
}

export function deleteCourse(courseId) {
  return requestWithDetails(`/courses/${encodeURIComponent(courseId)}`, { method: 'DELETE' });
}

export function importCourses(csvText, { dryRun = false } = {}) {
  const query = dryRun ? '?dryRun=true' : '';
  return requestWithDetails(`/courses/import${query}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/csv' },
    body: csvText,
  });
}
