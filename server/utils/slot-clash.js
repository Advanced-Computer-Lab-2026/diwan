import CourseOffering from '../models/course-offering.js';
import Slot from '../models/slot.js';

const normalizeRoom = (room) => String(room).trim().toLowerCase();

// Two slots clash when they use the same room on the same day and their times overlap.
// Two sessions clash when they use the same room on the same day and their times overlap.
const sessionsClash = (a, b) =>
  normalizeRoom(a.room) === normalizeRoom(b.room) &&
  a.day === b.day &&
  a.startTime < b.endTime &&
  b.startTime < a.endTime;

// A group can meet several times a week (its sessions). Returns the first pair of sessions
// from slots a and b that clash, or null.
export const findSessionClash = (a, b) => {
  for (const sessionA of a.sessions ?? []) {
    for (const sessionB of b.sessions ?? []) {
      if (sessionsClash(sessionA, sessionB)) return [sessionA, sessionB];
    }
  }
  return null;
};

const describeSlot = (slot, session, courseCode) =>
  `${courseCode ? `${courseCode} ` : ''}${slot.type} group ${slot.groupNumber} ` +
  `(${session.day} ${session.startTime}-${session.endTime}, room ${session.room})`;

// Returns every room clash between `slots` and each other, and between `slots` and the
// slots already saved for any offering in the same term. Pass `excludeSlotIds` when
// updating slots so they aren't compared against their own saved versions.
export const findRoomClashes = async (termId, slots, excludeSlotIds = []) => {
  const clashes = [];

  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const clash = findSessionClash(slots[i], slots[j]);
      if (clash) {
        clashes.push(`${describeSlot(slots[i], clash[0])} clashes with ${describeSlot(slots[j], clash[1])}`);
      }
    }
  }

  const termOfferings = await CourseOffering.find({ termId }).select('courseId').populate('courseId', 'code').lean();
  const courseCodeByOffering = new Map(
    termOfferings.map((offering) => [String(offering._id), offering.courseId?.code])
  );
  const savedSlots = await Slot.find({
    offeringId: { $in: termOfferings.map((offering) => offering._id) },
    _id: { $nin: excludeSlotIds },
  }).lean();

  for (const slot of slots) {
    for (const saved of savedSlots) {
      const clash = findSessionClash(slot, saved);
      if (clash) {
        clashes.push(
          `${describeSlot(slot, clash[0])} clashes with ${describeSlot(saved, clash[1], courseCodeByOffering.get(String(saved.offeringId)))}`
        );
      }
    }
  }

  return clashes;
};


// Every tutorial or lab that says it belongs to a lecture group must point at a lecture group
// of the same offering. `slots` are the groups being saved, `savedSlots` the ones already saved.
export const findMissingLectureGroups = (slots, savedSlots = []) => {
  const lectureGroups = new Set(
    [...savedSlots, ...slots].filter((slot) => slot.type === 'Lecture').map((slot) => slot.groupNumber)
  );
  return slots
    .filter((slot) => slot.type !== 'Lecture' && slot.lectureGroup != null && !lectureGroups.has(slot.lectureGroup))
    .map((slot) => `${slot.type} group ${slot.groupNumber} belongs to Lecture group ${slot.lectureGroup}, which doesn't exist`);
};