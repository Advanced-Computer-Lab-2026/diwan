import { request } from './api.js';

export async function getSchedulingPreferences(_user, options) {
  return request('/scheduling-preferences/me', options);
}

export async function saveSchedulingPreferences(_user, preferences, options) {
  const {
    preferredDays, avoidedDays, daysOff, preferredTimes, avoidedTimes,
    preferredGroups, priorityOrder, note,
  } = preferences;
  return request('/scheduling-preferences/me', {
    ...options,
    method: 'PUT',
    body: {
      preferredDays, avoidedDays, daysOff, preferredTimes, avoidedTimes,
      preferredGroups, priorityOrder, note,
    },
  });
}

export async function getStudentSchedulingPreferences(_user, studentId, options) {
  return request(`/scheduling-preferences/students/${encodeURIComponent(studentId)}`, options);
}
