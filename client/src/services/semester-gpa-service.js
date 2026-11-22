import { ApiError, request } from './api.js';

// The first argument is the logged-in user, because useResource passes it to every service
// function. It isn't used: the backend works out who you are itself.

// Req 118
export async function getSemesterGpas(user, studentId, options) {
  const data = await request(`/semester-gpas/students/${encodeURIComponent(studentId)}`, options);
  if (!Array.isArray(data.items)) throw new ApiError('The server returned an invalid response.', 502);
  return data;
}

// Req 118: records or corrects one semester's cumulative GPA
export function recordSemesterGpa(user, studentId, body) {
  return request(`/semester-gpas/students/${encodeURIComponent(studentId)}`, { method: 'PUT', body });
}
