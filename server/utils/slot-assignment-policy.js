import { createHash } from 'node:crypto';
import { getAllowance, getAllowanceIssues } from './credit-hours.js';
import { getEligibleCourses } from './eligible-courses.js';
import { mandatoryCandidates } from './mandatory-courses.js';
import { findSessionClash } from './slot-clash.js';
import { isDeadlineOpen } from '../validators/catalogue-validators.js';

const COMPONENTS = { Lecture: 'lectureHours', Tutorial: 'tutorialHours', Lab: 'labHours' };
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const unique = (values) => [...new Set(values)];
export const slotAssignmentId = (value) => {
  const id = typeof value?.toHexString === 'function' ? value.toHexString() : value;
  return typeof id === 'string' && /^[a-f\d]{24}$/i.test(id) ? id.toLowerCase() : null;
};
const idOf = slotAssignmentId;
const validCounters = (slot) => Number.isSafeInteger(slot.maxCapacity) && slot.maxCapacity > 0 &&
  Number.isSafeInteger(slot.assignedCount) && slot.assignedCount >= 0 && slot.assignedCount <= slot.maxCapacity;

// Counts change without changing what the staff member confirmed.
export const slotDefinitionToken = (slot) => createHash('sha256').update(JSON.stringify([
  idOf(slot._id), idOf(slot.offeringReference ?? slot.offeringId), slot.type, slot.groupNumber,
  slot.lectureGroup ?? null, slot.maxCapacity,
  Array.isArray(slot.sessions) ? slot.sessions.map((session) => session && [session.day, session.startTime, session.endTime, session.room]) : null,
])).digest('hex');

const validDefinition = (slot, course) => {
  const hours = course?.[COMPONENTS[slot.type]];
  return Object.hasOwn(COMPONENTS, slot.type) && Number.isFinite(hours) && hours >= 0 &&
    Number.isSafeInteger(slot.groupNumber) && slot.groupNumber > 0 &&
    (slot.lectureGroup == null || (slot.type !== 'Lecture' && Number.isSafeInteger(slot.lectureGroup) && slot.lectureGroup > 0)) &&
    (slot.type === 'Lecture' || !(course.lectureHours > 0) || slot.lectureGroup != null) &&
    Array.isArray(slot.sessions) && slot.sessions.length > 0 &&
    (hours === 0 || (Number.isInteger(hours / 2) && slot.sessions.length === hours / 2)) &&
    slot.sessions.every((session, index) =>
      session && DAYS.includes(session.day) && TIME.test(session.startTime) && TIME.test(session.endTime) &&
      session.startTime < session.endTime && typeof session.room === 'string' && session.room.trim() &&
      !slot.sessions.slice(index + 1).some((other) => other && findSessionClash({ sessions: [session] }, { sessions: [other] }, false)));
};

// Req 75-78: removal is cleanup, not a new academic or financial entitlement.
export const getSlotAssignmentPolicy = (context, course, offering, groups) => {
  const { student, term, schedule, courses, records, slots, courseIds, transactionsSupported, removedCourseIds = [] } = context;
  const base = [];
  if (!schedule) base.push('Create a Draft schedule before assigning groups.');
  else {
    if (schedule.status !== 'Draft') base.push('Only a Draft schedule can be edited.');
    if (!Number.isSafeInteger(schedule.__v) || schedule.__v < 0 || schedule.__v >= Number.MAX_SAFE_INTEGER) {
      base.push('The stored schedule version must be a non-negative safe integer.');
    }
  }
  const deadline = term?.advisingDeadline;
  if (!(deadline instanceof Date || typeof deadline === 'string') || !Number.isFinite(new Date(deadline).getTime())) {
    base.push('A valid advising deadline is required.');
  } else if (!isDeadlineOpen(new Date(deadline))) base.push('The advising period is closed.');

  const courseId = idOf(course._id);
  const selected = courseIds.some((id) => idOf(id) === courseId);
  if (!selected) base.push('Select this course in the draft before assigning groups.');
  const catalogue = new Map(courses.map((item) => [idOf(item._id), item]));
  if (schedule?.courseIds !== undefined && (!Array.isArray(schedule.courseIds) ||
      schedule.courseIds.some((id) => !idOf(id) || !catalogue.has(idOf(id))))) {
    base.push('The schedule contains unknown or malformed course references.');
  }
  const assignedIds = Array.isArray(schedule?.slotIds) ? schedule.slotIds.map(idOf) : [];
  if (schedule?.slotIds !== undefined && !Array.isArray(schedule.slotIds)) base.push('The stored slot references are invalid.');
  if (assignedIds.some((id) => !id || !slots.some((slot) => idOf(slot._id) === id)) ||
      new Set(assignedIds).size !== assignedIds.length || slots.some((slot) =>
        !idOf(slot.offeringId?._id) || idOf(slot.offeringId?.termId) !== idOf(term._id) ||
        !catalogue.has(idOf(slot.offeringId?.courseId)))) {
    base.push('Assigned groups contain duplicate, unknown or unresolved ownership references.');
  }
  const requiredTypes = Object.entries(COMPONENTS).filter(([, field]) => Number.isFinite(course[field]) && course[field] > 0)
    .map(([type]) => type);
  const normalizedRecords = records.map((record) => ({ ...record, courseId: idOf(record.courseId) }));
  const assignment = [...base, ...getAllowanceIssues(student)];
  if (records.some((record) => !idOf(record.courseId) || !catalogue.has(idOf(record.courseId)) ||
      !['passed', 'failed', 'unattended', 'current'].includes(record.result) ||
      !/^\d{4}\/\d{4}$/.test(record.academicYear) ||
      !['Winter', 'Spring', 'Summer', 'Makeup 1', 'Makeup 2'].includes(record.season))) {
    assignment.push('Academic records contain unknown or malformed eligibility information.');
  }
  // Req 76: repeat mandatory courses use the same cohort/progression/prerequisite policy.
  const eligible = getEligibleCourses({ student, term, courses, offerings: offering ? [offering] : [],
    records: normalizedRecords.map((record) => ['failed', 'unattended'].includes(record.result) ? { ...record, result: 'current' } : record),
  });
  assignment.push(...eligible.unavailableReasons);
  if (!eligible.courses.some(({ id }) => id === courseId)) {
    assignment.push('This course is not eligible for this student in the selected published offering.');
  }
  if (Object.values(COMPONENTS).some((field) => !Number.isFinite(course[field]) || course[field] < 0)) {
    assignment.push('Course component hours are invalid.');
  } else if (Object.values(COMPONENTS).some((field) => course[field] > 0 && !Number.isInteger(course[field] / 2))) {
    assignment.push('Course component hours must describe whole weekly sessions (2 hours = 1 session).');
  }
  if (mandatoryCandidates(normalizedRecords, removedCourseIds).some((record) => !courseIds.some((id) => idOf(id) === record.courseId))) {
    assignment.push('Select all mandatory courses before assigning groups.');
  }
  let hours = 0;
  for (const id of new Set(courseIds.map(idOf))) {
    const selectedCourse = catalogue.get(id);
    if (!selectedCourse || !Number.isFinite(selectedCourse.creditHours) || selectedCourse.creditHours < 0) {
      hours = null;
      break;
    }
    hours += selectedCourse.creditHours;
  }
  if (hours === null || !Number.isFinite(hours)) assignment.push('Selected course credit hours cannot be determined safely.');
  else if (getAllowance(student) !== null && hours > getAllowance(student)) {
    // Req 76: approval is not activation; the settlement integration is not built.
    assignment.push('Selected courses exceed the allowed credit hours. Extra-hours activation is not integrated.');
  }
  if (schedule?.bachelorProject) assignment.push('Bachelor-project companions require activated extra hours. Extra-hours activation is not integrated.');
  if (slots.some((slot) => !validDefinition(slot, catalogue.get(idOf(slot.offeringId?.courseId))))) {
    assignment.push('An assigned group has invalid timetable metadata.');
  }
  if (slots.some((slot) => !validCounters(slot) || slot.assignedCount <= 0)) {
    assignment.push('An assigned group has invalid capacity counters. Repair its counters before assigning or changing groups.');
  }

  const courseSlots = slots.filter((slot) => idOf(slot.offeringId?.courseId) === courseId);
  const dependsOn = (lecture) => courseSlots.some((slot) =>
    idOf(slot.offeringId?._id) === idOf(lecture.offeringId?._id ?? lecture.offeringId) &&
    (!Object.hasOwn(COMPONENTS, slot.type) || (slot.type !== 'Lecture' &&
      (slot.lectureGroup == null ? course.lectureHours !== 0
        : !Number.isSafeInteger(slot.lectureGroup) || slot.lectureGroup < 1 || slot.lectureGroup === lecture.groupNumber))));
  return {
    selected, requiredTypes, blockingReasons: unique(assignment),
    groups: groups.map((slot) => {
      const id = idOf(slot._id);
      const assigned = assignedIds.includes(id);
      const sameType = courseSlots.filter((current) => current.type === slot.type);
      const current = sameType.length === 1 ? sameType[0] : null;
      const reasons = [...assignment];
      const removalReasons = [...base];
      if (!transactionsSupported) {
        reasons.push('Slot changes are unavailable.');
        removalReasons.push('Slot changes are unavailable.');
      }
      if (!assigned) removalReasons.push('This group is not assigned in the draft.');
      if (!Object.hasOwn(COMPONENTS, slot.type) || !Number.isSafeInteger(slot.groupNumber) || slot.groupNumber < 1 ||
          (slot.lectureGroup != null && (slot.type === 'Lecture' || !Number.isSafeInteger(slot.lectureGroup) || slot.lectureGroup < 1))) {
        removalReasons.push('This group has invalid component or parent metadata.');
      }
      if (!validCounters(slot) || (assigned && slot.assignedCount === 0)) {
        reasons.push('This group has invalid capacity counters.');
        removalReasons.push('This group has invalid capacity counters.');
      }
      if (!validDefinition(slot, course)) reasons.push('This group has invalid timetable metadata.');
      if (!requiredTypes.includes(slot.type)) reasons.push('This component is not required for this course.');
      else if (!Array.isArray(slot.sessions) || slot.sessions.length !== course[COMPONENTS[slot.type]] / 2) {
        reasons.push(`This ${slot.type} group must match the course hours: 2 hours require exactly one weekly session.`);
      }
      if (assigned) reasons.push('This group is already assigned.');
      if (sameType.length > 1) reasons.push('Multiple groups of this component are assigned. Remove groups before assigning another.');
      if (validCounters(slot) && slot.assignedCount >= slot.maxCapacity) reasons.push('This group has no remaining seats.');
      if (current && !assigned && (!validCounters(current) || current.assignedCount === 0)) reasons.push('The current group has invalid capacity counters.');
      if (slot.type !== 'Lecture') {
        if (course.lectureHours > 0 && slot.lectureGroup == null) reasons.push('This child group needs a Lecture parent for this course.');
        else if (slot.lectureGroup != null && !courseSlots.some((lecture) =>
          lecture.type === 'Lecture' && idOf(lecture.offeringId?._id) === idOf(slot.offeringId) && lecture.groupNumber === slot.lectureGroup)) {
          reasons.push('Assign the matching Lecture group before assigning this child group.');
        }
      }
      // Req 76-77: when a course has both, the Lab number must equal the Tutorial number (Tutorial 8 -> Lab 8)
      const partnerType = { Tutorial: 'Lab', Lab: 'Tutorial' }[slot.type];
      if (!assigned && partnerType && requiredTypes.includes('Tutorial') && requiredTypes.includes('Lab')) {
        const partner = courseSlots.find((other) => other.type === partnerType && idOf(other.offeringId?._id) === idOf(slot.offeringId));
        if (partner && partner.groupNumber !== slot.groupNumber) {
          reasons.push(`The ${partnerType} ${partner.groupNumber} is assigned: the Tutorial and Lab must have the same number.`);
        }
      }
      if (!assigned && slot.type === 'Lecture' && courseSlots.some((child) =>
        idOf(child.offeringId?._id) === idOf(slot.offeringId) &&
        (!Object.hasOwn(COMPONENTS, child.type) || (child.type !== 'Lecture' &&
          (!Number.isSafeInteger(child.lectureGroup) || child.lectureGroup < 1 || child.lectureGroup !== slot.groupNumber))))) {
        reasons.push('Remove incompatible Tutorial and Lab groups before assigning this Lecture group.');
      }
      if (current && !assigned && current.type === 'Lecture' && dependsOn(current)) reasons.push('Remove dependent Tutorial and Lab groups before changing the Lecture group.');
      if (assigned && slot.type === 'Lecture' && dependsOn(slot)) removalReasons.push('Remove dependent Tutorial and Lab groups before removing the Lecture group.');
      const retained = slots.filter((other) => idOf(other._id) !== id && idOf(other._id) !== idOf(current?._id));
      if (validDefinition(slot, course) && retained.some((other) =>
        validDefinition(other, catalogue.get(idOf(other.offeringId?.courseId))) && findSessionClash(slot, other, false))) {
        reasons.push('This group overlaps another assigned group.');
      }
      const blockingReasons = unique(reasons);
      const removalBlockingReasons = unique(removalReasons);
      return {
        id, type: Object.hasOwn(COMPONENTS, slot.type) ? slot.type : null,
        groupNumber: Number.isSafeInteger(slot.groupNumber) && slot.groupNumber > 0 ? slot.groupNumber : null,
        lectureGroup: Number.isSafeInteger(slot.lectureGroup) && slot.lectureGroup > 0 ? slot.lectureGroup : null,
        sessions: Array.isArray(slot.sessions) ? slot.sessions.filter(Boolean).map((session) => ({
          day: typeof session.day === 'string' ? session.day : null,
          startTime: typeof session.startTime === 'string' ? session.startTime : null,
          endTime: typeof session.endTime === 'string' ? session.endTime : null,
          room: typeof session.room === 'string' ? session.room : null,
        })) : [],
        maxCapacity: Number.isSafeInteger(slot.maxCapacity) && slot.maxCapacity > 0 ? slot.maxCapacity : null,
        assignedCount: Number.isSafeInteger(slot.assignedCount) && slot.assignedCount >= 0 ? slot.assignedCount : null,
        remainingCapacity: validCounters(slot) ? slot.maxCapacity - slot.assignedCount : null,
        assigned, currentSlotId: current ? idOf(current._id) : null, definitionToken: slotDefinitionToken(slot),
        canAssign: !assigned && sameType.length === 0 && blockingReasons.length === 0,
        canChange: !assigned && current !== null && blockingReasons.length === 0,
        canRemove: assigned && removalBlockingReasons.length === 0,
        blockingReasons, removalBlockingReasons,
      };
    }),
  };
};
