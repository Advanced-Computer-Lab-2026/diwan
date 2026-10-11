import { request } from './api.js';

export function getAcademicHistory(_user, studentId, options) {
  return request(`/academic-history/${encodeURIComponent(studentId)}`, options);
}
