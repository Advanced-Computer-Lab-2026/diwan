import { request } from './api.js';

export function getAdvisingDetails(user, studentId, options) {
  return request(`/advising-schedules/${encodeURIComponent(studentId)}/details`, options);
}
