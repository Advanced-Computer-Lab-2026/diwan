import { gucSlotFor } from '../config/guc-slots.js';

const TYPE_ORDER = ['Lecture', 'Tutorial', 'Lab'];
const SHORT_TYPE = { Lecture: 'L', Tutorial: 'T', Lab: 'Lab' };

const idOf = (record) => String(record?._id ?? record?.id ?? '');
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

export const sortGroups = (slots = []) => [...slots].sort((a, b) =>
  TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || a.groupNumber - b.groupNumber);

export const groupLabel = (slot) => `${slot.type} ${slot.groupNumber}`;

// A tutorial or lab clashes when it meets at the same time as the lecture group it is paired with,
// because the same students attend both. Two lecture groups (or two tutorials) may share a time.
export function findOfferingClashes(slots = []) {
  const lectures = slots.filter((slot) => slot.type === 'Lecture');
  const clashes = [];
  for (const slot of slots) {
    if (slot.type === 'Lecture' || slot.lectureGroup == null) continue;
    const lecture = lectures.find((record) => Number(record.groupNumber) === Number(slot.lectureGroup));
    if (!lecture) continue;
    for (const session of slot.sessions ?? []) {
      const other = (lecture.sessions ?? []).find((lectureSession) => overlaps(session, lectureSession));
      if (other) clashes.push({ slotId: idOf(slot), lectureId: idOf(lecture), day: session.day, message: `${groupLabel(slot)} meets at the same time as its paired ${groupLabel(lecture)} on ${session.day} (${session.startTime}–${session.endTime}).` });
    }
  }
  return clashes;
}

// One WeeklyGrid box per session of every group in the offering
export function offeringScheduleBoxes(slots = [], courseCode = '', clashes = []) {
  const clashing = new Set(clashes.flatMap((clash) => [clash.slotId, clash.lectureId]));
  return sortGroups(slots).flatMap((slot) => (slot.sessions ?? []).map((session, index) => ({
    key: `${idOf(slot)}-${index}`,
    day: session.day,
    startTime: session.startTime,
    group: slot.type === 'Lecture' || slot.lectureGroup == null ? groupLabel(slot) : `${groupLabel(slot)} (${SHORT_TYPE.Lecture}${slot.lectureGroup})`,
    course: courseCode,
    room: session.room ? `Room ${session.room}` : '',
    time: gucSlotFor(session.startTime, session.endTime) ? null : `${session.startTime}–${session.endTime}`,
    state: clashing.has(idOf(slot)) ? 'clash' : undefined,
  })));
}
