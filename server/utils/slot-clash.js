import CourseOffering from '../models/course-offering.js';
import Slot from '../models/slot.js';

const normalizeRoom = (room) => String(room).trim().toLowerCase();

// Two slots clash when they use the same room on the same day and their times overlap.
export const slotsClash = (a, b) =>
  normalizeRoom(a.room) === normalizeRoom(b.room) &&
  a.day === b.day &&
  a.startTime < b.endTime &&
  b.startTime < a.endTime;

const describeSlot = (slot, courseCode) =>
  `${courseCode ? `${courseCode} ` : ''}${slot.type} group ${slot.groupNumber} ` +
  `(${slot.day} ${slot.startTime}-${slot.endTime}, room ${slot.room})`;

// Returns every room clash between `slots` and each other, and between `slots` and the
// slots already saved for any offering in the same term. Pass `excludeSlotIds` when
// updating slots so they aren't compared against their own saved versions.
export const findRoomClashes = async (termId, slots, excludeSlotIds = []) => {
  const clashes = [];

  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      if (slotsClash(slots[i], slots[j])) {
        clashes.push(`${describeSlot(slots[i])} clashes with ${describeSlot(slots[j])}`);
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
      if (slotsClash(slot, saved)) {
        clashes.push(
          `${describeSlot(slot)} clashes with ${describeSlot(saved, courseCodeByOffering.get(String(saved.offeringId)))}`
        );
      }
    }
  }

  return clashes;
};
