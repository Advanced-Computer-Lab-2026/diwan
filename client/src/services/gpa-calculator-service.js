import { request } from './api.js';

// The first argument is the logged-in user, because useResource passes it to every service
// function. It isn't used: the backend works out who you are itself.

// Sprint 3 GPA calculator
export function getMyGpaCalculator(user, options) {
  return request('/gpa-calculator/me', options);
}

// Sprint 3 GPA calculator: nothing is saved
export function previewMyGpa(user, body) {
  return request('/gpa-calculator/me/preview', { method: 'POST', body });
}
