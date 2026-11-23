import { findSessionClash } from './slot-clash.js';

// A tutorial or lab clashes with its paired lecture when any of their sessions overlap, whatever the room:
// the same students attend both. Returns the first overlapping pair of sessions, or null.
export const findPairingClash = (slot, lecture) => findSessionClash(slot, lecture, false);

export const describePairingClash = (courseCode, slot, lecture, [session]) =>
  `${courseCode ? `${courseCode} ` : ''}${slot.type} group ${slot.groupNumber} with Lecture group ${lecture.groupNumber}, ` +
  `but they meet at the same time on ${session.day} (${session.startTime}-${session.endTime})`;
