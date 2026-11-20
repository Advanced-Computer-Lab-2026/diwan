import { latestCourseRecords } from './mandatory-courses.js';
import { isAdvisingOpen } from './scheduling-preferences.js';

export const getDraftCourseRemovalPolicy = ({
  term, schedule, courses = [], records = [], slots = [], transactionsSupported = false, removedCourseIds = [],
}) => {
  const idOf = (value) => {
    const id = typeof value?.toHexString === 'function' ? value.toHexString() : value;
    return typeof id === 'string' && /^[a-f\d]{24}$/i.test(id) ? id.toLowerCase() : null;
  };
  const selectionIssues = [];
  const removalBlockingReasons = [];
  if (!schedule) {
    removalBlockingReasons.push('An existing Draft schedule is required. Create the draft before removing courses.');
  } else {
    if (!['Draft', 'Ready for Student Review', 'Processed'].includes(schedule.status)) {
      removalBlockingReasons.push('The stored schedule status is invalid.');
    } else if (schedule.status !== 'Draft') {
      removalBlockingReasons.push('Only a Draft schedule can be edited.');
    }
    if (!Number.isSafeInteger(schedule.__v) || schedule.__v < 0 || schedule.__v >= Number.MAX_SAFE_INTEGER) {
      removalBlockingReasons.push('The stored schedule version must be a non-negative safe integer.');
    }
  }
  const deadline = term?.advisingDeadline;
  if (!(deadline instanceof Date || typeof deadline === 'string') ||
      !Number.isFinite(new Date(deadline).getTime())) {
    removalBlockingReasons.push('A valid advising deadline is required.');
  } else if (!isAdvisingOpen(term)) {
    removalBlockingReasons.push('The advising period is closed.');
  }

  const catalogue = new Map(courses.filter((course) => idOf(course?._id))
    .map((course) => [idOf(course._id), course]));
  const selectedIds = new Set();
  const explicitIds = new Set();
  if (schedule?.courseIds !== undefined && !Array.isArray(schedule.courseIds)) {
    selectionIssues.push('Selected courses contain invalid explicit course references.');
  }
  for (const ref of Array.isArray(schedule?.courseIds) ? schedule.courseIds : []) {
    const id = idOf(ref);
    if (id) {
      selectedIds.add(id);
      explicitIds.add(id);
    } else {
      selectionIssues.push('Selected courses contain an invalid explicit course reference.');
    }
  }

  const blockSlotResolution = (reason) => {
    selectionIssues.push(reason);
    removalBlockingReasons.push(reason);
  };
  const slotMap = new Map(slots.filter((slot) => idOf(slot?._id))
    .map((slot) => [idOf(slot._id), slot]));
  const courseSlots = new Map();
  if (schedule?.slotIds !== undefined && !Array.isArray(schedule.slotIds)) {
    blockSlotResolution('The stored slot references are invalid; course ownership cannot be determined.');
  }
  const slotIds = new Set((Array.isArray(schedule?.slotIds) ? schedule.slotIds : []).map(idOf));
  for (const slotId of slotIds) {
    if (!slotId) {
      blockSlotResolution('The schedule contains an invalid slot reference; course ownership cannot be determined.');
      continue;
    }
    const slot = slotMap.get(slotId);
    if (!slot) {
      blockSlotResolution(`Selected slot ${slotId} is missing; course ownership cannot be determined.`);
      continue;
    }
    const offering = slot.offeringId;
    const courseId = idOf(offering?.courseId);
    // Keep known course identities visible even when the offering belongs to another term.
    if (courseId) {
      selectedIds.add(courseId);
      const assigned = courseSlots.get(courseId) ?? [];
      assigned.push(slot);
      courseSlots.set(courseId, assigned);
    }
    if (!idOf(offering?._id)) {
      blockSlotResolution(`Selected slot ${slotId} has a missing or invalid offering reference; course ownership cannot be determined.`);
    } else if (!courseId) {
      blockSlotResolution(`Selected slot ${slotId} has an invalid course reference; course ownership cannot be determined.`);
    }
    if (offering && (!idOf(offering.termId) || idOf(offering.termId) !== idOf(term?._id))) {
      blockSlotResolution(`Selected slot ${slotId} has a wrong or unresolved term reference.`);
    }
  }

  // Normalize raw IDs before applying the shared year/season ordering, including orphan courses.
  const latest = new Map(latestCourseRecords(records.filter((record) => idOf(record?.courseId))
    .map((record) => ({ ...record, courseId: idOf(record.courseId) })))
    .map((record) => [record.courseId, record]));
  const baseReasons = [...new Set(removalBlockingReasons)];
  const removed = new Set(removedCourseIds.map(idOf));
  const selectedCourses = [...selectedIds].map((id) => {
    const course = catalogue.get(id);
    if (!course) selectionIssues.push(`Selected course ${id} is missing from the catalogue.`);
    const assigned = courseSlots.get(id) ?? [];
    const record = latest.get(id);
    const mandatory = !record || ['current', 'passed'].includes(record.result) ? false
      : ['failed', 'unattended'].includes(record.result) ? !removed.has(id) : null;
    const blockingReasons = [...baseReasons];
    if (mandatory === true) {
      blockingReasons.push('Mandatory courses with a latest failed or unattended result cannot be removed.');
    } else if (mandatory === null) {
      blockingReasons.push('The latest academic-record result is unknown or invalid; mandatory status cannot be determined.');
    }
    if (assigned.some((slot) => !Number.isSafeInteger(slot.maxCapacity) || slot.maxCapacity <= 0 ||
        !Number.isSafeInteger(slot.assignedCount) || slot.assignedCount <= 0 || slot.assignedCount > slot.maxCapacity)) {
      blockingReasons.push('An assigned slot has invalid capacity counters; maxCapacity and assignedCount must be positive safe integers with assignedCount no greater than maxCapacity.');
    }
    if (assigned.length > 0 && transactionsSupported !== true) {
      blockingReasons.push('Removing assigned slots requires a replica-set MongoDB transaction.');
    }
    return {
      id,
      code: typeof course?.code === 'string' && course.code.trim() ? course.code : null,
      name: typeof course?.name === 'string' && course.name.trim() ? course.name : null,
      creditHours: Number.isFinite(course?.creditHours) && course.creditHours >= 0 ? course.creditHours : null,
      explicitlySelected: explicitIds.has(id),
      assignedSlotCount: assigned.length,
      mandatory,
      canRemove: blockingReasons.length === 0,
      blockingReasons,
    };
  });
  selectedCourses.sort((left, right) => {
    if (left.code === null && right.code !== null) return 1;
    if (left.code !== null && right.code === null) return -1;
    return (left.code ?? '').toUpperCase().localeCompare((right.code ?? '').toUpperCase()) ||
      left.id.localeCompare(right.id);
  });
  return {
    selectedCourses,
    selectionIssues: [...new Set(selectionIssues)],
    draft: { canRemove: baseReasons.length === 0, removalBlockingReasons: baseReasons },
  };
};
