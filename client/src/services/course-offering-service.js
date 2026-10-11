import { request as apiRequest } from './api.js';

// Calls the server's /api/course-offerings endpoints (Req 22, 23, 25, 26, 27).
// The server checks the login cookie and the Administrator role on every request.

export const SLOT_TYPES = ['Lecture', 'Tutorial', 'Lab'];
export const SLOT_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
export const MAJORS = ['CS', 'DMET'];

const request = (path, options) => apiRequest(`/course-offerings${path}`, options);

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
export const setPublication = (user, { termId, publish, offeringIds }) =>
  request('/publish', { method: 'PATCH', body: { termId, publish, offeringIds } });
