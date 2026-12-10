import { request } from './api.js';

// The first argument is the logged-in user, because useResource passes it to every service
// function. It isn't used: the backend works out who you are itself.

// Drops empty filters so the URL only carries what the user chose
const toQuery = (filters) => new URLSearchParams(
  Object.entries(filters).filter(([, value]) => value !== '' && value != null),
);

// Sprint 3: the advising student's advisor, free slots and bookings
export function getMyOfficeHours(user, options) {
  return request('/office-hours/me', options);
}

// Sprint 3: book a free slot
export function bookOfficeHour(user, officeHourId) {
  return request(`/office-hours/me/${encodeURIComponent(officeHourId)}/book`, { method: 'PATCH' });
}

// Sprint 3: cancel the student's own booking
export function cancelOfficeHourBooking(user, officeHourId) {
  return request(`/office-hours/me/${encodeURIComponent(officeHourId)}/cancel`, { method: 'PATCH' });
}

// Sprint 3: the advisor's own slots
export function listOfficeHours(user, filters, options) {
  return request(`/office-hours?${toQuery(filters)}`, options);
}

// Sprint 3: publish a slot
export function createOfficeHour(user, body) {
  return request('/office-hours', { method: 'POST', body });
}

// Sprint 3: delete a free slot
export function deleteOfficeHour(user, officeHourId) {
  return request(`/office-hours/${encodeURIComponent(officeHourId)}`, { method: 'DELETE' });
}
