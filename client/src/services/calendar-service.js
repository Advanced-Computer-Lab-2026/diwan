import { request } from './api.js';

// Req 116: Google's sign-in link for syncing the logged-in student's processed schedule
export function connectGoogleCalendar(_user) {
  return request('/calendar/google/connect', { method: 'POST' });
}
