import { request } from './api-client.js';

export function loginToApi(email, password) {
  return request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
}

export function logoutFromApi() {
  return request('/auth/logout', { method: 'POST' });
}

export function getApiUser() {
  return request('/auth/me');
}
