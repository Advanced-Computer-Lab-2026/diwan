import { request } from './api.js';

// The first argument is the logged-in user, because useResource passes it to every service
// function. It isn't used: the backend works out who you are itself.

// Sprint 1 feedback: terms and courses for the term picker
export function getLecturePairingSetup(user, options) {
  return request('/lecture-pairings/options', options);
}

export function listLecturePairingOfferings(user, termId, options) {
  return request(`/lecture-pairings?${new URLSearchParams({ termId })}`, options);
}

export function getLecturePairingOffering(user, offeringId, options) {
  return request(`/lecture-pairings/${encodeURIComponent(offeringId)}`, options);
}

// Only the paired lecture group changes; the server keeps times and rooms
export function updateLecturePairing(user, offeringId, slotId, lectureGroup) {
  return request(`/lecture-pairings/${encodeURIComponent(offeringId)}/slots/${encodeURIComponent(slotId)}`, { method: 'PATCH', body: { lectureGroup } });
}
