import { ApiError } from './api.js';

// Calls the server's /api/course-offerings endpoints (Req 22, 23, 25, 26, 27).
// The server checks the login cookie and the Administrator role on every request.

export const SLOT_TYPES = ['Lecture', 'Tutorial', 'Lab'];
export const SLOT_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
export const MAJORS = ['CS', 'DMET'];

// Keep both the existing reasons array and additive, path-specific validation details.
async function request(path, { body, ...options } = {}) {
  const response = await fetch(`/api/course-offerings${path}`, {
    ...options,
    credentials: 'include',
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => null);
  if (options.signal?.aborted) throw new DOMException('Request aborted', 'AbortError');
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event('diwan:session-expired'));
    const error = new ApiError(data?.message || `Request failed (${response.status}).`, response.status, Array.isArray(data?.errors) ? data.errors : []);
    error.code = data?.code;
    error.details = data?.details;
    throw error;
  }
  if (data === null) throw new ApiError('The server returned an invalid response.', 502);
  return data;
}

// The first argument is the signed-in user, which the page hooks pass to every service call.
// The server identifies the user from the login cookie instead, so it is not sent.

// GET /api/course-offerings/options
export const getOfferingSetup = (user, { signal } = {}) => request('/options', { signal });

// GET /api/course-offerings?termId=
export const getCourseOfferings = (user, termId, { signal } = {}) =>
  request(`?termId=${encodeURIComponent(termId)}`, { signal });

// GET /api/course-offerings/:id
export const getCourseOffering = (user, offeringId, { signal } = {}) =>
  request(`/${encodeURIComponent(offeringId)}`, { signal });

// POST /api/course-offerings
export const createCourseOffering = (user, body) => request('', { method: 'POST', body });

// PATCH /api/course-offerings/:id
export const updateCourseOffering = (user, offeringId, body) =>
  request(`/${encodeURIComponent(offeringId)}`, { method: 'PATCH', body });

// POST /api/course-offerings/:id/slots
export const addSlot = (user, offeringId, body) =>
  request(`/${encodeURIComponent(offeringId)}/slots`, { method: 'POST', body });

// PATCH /api/course-offerings/:id/slots/:slotId
export const updateSlot = (user, offeringId, slotId, body) =>
  request(`/${encodeURIComponent(offeringId)}/slots/${encodeURIComponent(slotId)}`, { method: 'PATCH', body });

// DELETE /api/course-offerings/:id/slots/:slotId
export const deleteSlot = (user, offeringId, slotId) =>
  request(`/${encodeURIComponent(offeringId)}/slots/${encodeURIComponent(slotId)}`, { method: 'DELETE' });

// DELETE /api/course-offerings/:id
export const deleteCourseOffering = (user, offeringId) =>
  request(`/${encodeURIComponent(offeringId)}`, { method: 'DELETE' });

// PATCH /api/course-offerings/publish
export const setPublication = (user, { termId, publish, offeringIds }) => {
  if (!Array.isArray(offeringIds) || offeringIds.length === 0) {
    return Promise.reject(new ApiError('Select the exact offerings to change first.', 400));
  }
  return request('/publish', { method: 'PATCH', body: { termId, publish, offeringIds: [...new Set(offeringIds)] } });
};

// POST /api/course-offerings/duplicate (Req 24): copies a previous term's offerings into termId as drafts
export const duplicateCourseOfferings = (user, { sourceAcademicYear, sourceSeason, termId }) =>
  request('/duplicate', { method: 'POST', body: { sourceAcademicYear, sourceSeason, termId } });
