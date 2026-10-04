import CourseOffering from '../models/course-offering.js';

const normalizeRoom = (room) => String(room).trim().toLowerCase();

// Two slots clash when they use the same room on the same day and their times overlap.
export const slotsClash = (a, b) =>
  normalizeRoom(a.room) === normalizeRoom(b.room) &&
  a.day === b.day &&
  a.startTime < b.endTime &&
  b.startTime < a.endTime;

const describeSlot = (slot) =>
  `${slot.type} group ${slot.groupNumber} (${slot.day} ${slot.startTime}-${slot.endTime}, room ${slot.room})`;

// Returns every room clash between `slots` and each other, and between `slots` and the
// other offerings in the same term. Pass `excludeOfferingId` when updating an existing
// offering so it isn't compared against its own saved slots.
export const findRoomClashes = async (termId, slots, excludeOfferingId = null) => {
  const clashes = [];

  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      if (slotsClash(slots[i], slots[j])) {
        clashes.push(`${describeSlot(slots[i])} clashes with ${describeSlot(slots[j])} in the same offering`);
      }
    }
  }

  const filter = { term: termId };
  if (excludeOfferingId) filter._id = { $ne: excludeOfferingId };
  const otherOfferings = await CourseOffering.find(filter).select('course slots').lean();

  for (const slot of slots) {
    for (const other of otherOfferings) {
      for (const otherSlot of other.slots) {
        if (slotsClash(slot, otherSlot)) {
          clashes.push(
            `${describeSlot(slot)} clashes with ${describeSlot(otherSlot)} of offering ${other._id}`
          );
        }
      }
    }
  }

  return clashes;
};