import { request } from './api.js';

export async function getStudentMandatoryCourses(_user, studentId, options) {
  return request(`/mandatory-courses/students/${encodeURIComponent(studentId)}`, options);
}
