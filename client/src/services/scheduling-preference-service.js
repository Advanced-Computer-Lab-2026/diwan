import { request } from './api-client.js';

export function getMine() {
  return request('/scheduling-preferences/me');
}

export function saveMine({ entries, note }) {
  return request('/scheduling-preferences/me', {
    method: 'PUT',
    body: JSON.stringify({ entries, note }),
  });
}

export function getForStudent(studentId) {
  return request(`/scheduling-preferences/students/${encodeURIComponent(studentId)}`);
}
