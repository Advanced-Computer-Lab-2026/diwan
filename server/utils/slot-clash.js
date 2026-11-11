import CourseOffering from '../models/course-offering.js';
import Slot from '../models/slot.js';
import StudentSchedule from '../models/student-schedule.js';
import ScheduleTemplate from '../models/schedule-template.js';

const normalizeRoom = (room) => String(room).trim().toLowerCase();

// Adjacent meetings do not overlap, regardless of room.
const timesClash = (a, b) =>
  a.day === b.day &&
  a.startTime < b.endTime &&
  b.startTime < a.endTime;

// A group can meet several times a week (its sessions). Returns the first pair of sessions
// from slots a and b that clash, or null.
export const findSessionClash = (a, b, roomOnly = true) => {
  for (const sessionA of a.sessions ?? []) {
    for (const sessionB of b.sessions ?? []) {
      if (sessionA && sessionB && timesClash(sessionA, sessionB)
        && (!roomOnly || normalizeRoom(sessionA.room) === normalizeRoom(sessionB.room))) return [sessionA, sessionB];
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

// A timetable conflict does not depend on room. Only compare against OTHER slots
// in records referencing this slot, never its own persisted meeting times.
export const findScheduleClashes = async (slot) => {
  const clashes = [];
  for (const [Model, label] of [[StudentSchedule, 'Student schedule'], [ScheduleTemplate, 'Schedule template']]) {
    const records = await Model.find({ slotIds: slot._id }).select('slotIds').lean();
    const otherIds = [...new Set(records.flatMap((record) => record.slotIds.map(String)))]
      .filter((id) => id !== String(slot._id));
    const others = await Slot.find({ _id: { $in: otherIds } }).lean();
    for (const record of records) {
      const ids = new Set(record.slotIds.map(String));
      for (const other of others) {
        if (!ids.has(String(other._id))) continue;
        const clash = findSessionClash(slot, other, false);
        if (clash) clashes.push(`${label} ${record._id}: ${describeSlot(slot, clash[0])} clashes with ${describeSlot(other, clash[1])}`);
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

// Req 24: an instructor conflict is two offerings sharing an instructor whose Lecture groups
// overlap in time (any room). Tutorials and labs are left out: teaching assistants usually run them.
// `offerings` are [{ code, instructorIds: [id or { _id, fullName }], slots: [slot] }].
export const findInstructorClashes = (offerings) => {
  const instructorsOf = (offering) => new Map((offering.instructorIds ?? []).map((instructor) => [
    String(instructor?._id ?? instructor), instructor?.fullName ?? String(instructor),
  ]));
  const lecturesOf = (offering) => (offering.slots ?? []).filter((slot) => slot.type === 'Lecture');
  const clashes = [];

  for (let i = 0; i < offerings.length; i++) {
    for (let j = i + 1; j < offerings.length; j++) {
      const [a, b] = [offerings[i], offerings[j]];
      const others = instructorsOf(b);
      const shared = [...instructorsOf(a)].filter(([id]) => others.has(id)).map(([, name]) => name);
      if (!shared.length) continue;
      for (const lectureA of lecturesOf(a)) {
        for (const lectureB of lecturesOf(b)) {
          const clash = findSessionClash(lectureA, lectureB, false);
          if (clash) {
            clashes.push(`${shared.join(', ')} teaches ${describeSlot(lectureA, clash[0], a.code)} and ${describeSlot(lectureB, clash[1], b.code)} at the same time`);
          }
        }
      }
    }
  }

  return clashes;
};
