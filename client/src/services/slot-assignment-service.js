import { ApiError, request } from './api.js';
import { validateEligibleCourses } from './eligible-course-service.js';

const TYPES = ['Lecture', 'Tutorial', 'Lab'];
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const text = (value) => typeof value === 'string' && Boolean(value.trim());
const reasons = (value) => Array.isArray(value) && value.every(text);
const unique = (values) => new Set(values).size === values.length;
const count = (value) => Number.isSafeInteger(value) && value >= 0;
const positive = (value) => Number.isSafeInteger(value) && value > 0;
const time = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const primitive = (value) => value === null || ['string', 'boolean'].includes(typeof value) || Number.isFinite(value);
const validComponent = (group) => TYPES.includes(group.type) && positive(group.groupNumber)
  && (group.type !== 'Lecture' || group.lectureGroup === null);
const validSessions = (sessions) => Array.isArray(sessions) && sessions.length > 0 && sessions.every((session) => session && DAYS.includes(session.day)
  && time(session.startTime) && time(session.endTime) && session.startTime < session.endTime && text(session.room));
const validCounters = (group) => positive(group.maxCapacity) && count(group.assignedCount) && count(group.remainingCapacity)
  && group.maxCapacity >= group.assignedCount && group.remainingCapacity === group.maxCapacity - group.assignedCount
  && (!group.assigned || group.assignedCount > 0);
const pathFor = (studentId, courseId) => `/slot-assignments/students/${encodeURIComponent(studentId)}/courses/${encodeURIComponent(courseId)}`;

function invalid() {
  throw new ApiError('The server returned an invalid slot-assignment record.', 502);
}

function validateSlotAssignments(data, studentId, courseId, termId) {
  const workspace = validateEligibleCourses(data?.workspace, studentId, termId);
  const course = data?.course;
  const groups = data?.groups;
  if (!course || course.id !== courseId || ![course.code, course.name].every((value) => value === null || text(value))
    || typeof course.selected !== 'boolean' || !Array.isArray(course.requiredTypes)
    || !unique(course.requiredTypes) || course.requiredTypes.some((type) => !TYPES.includes(type))
    || typeof data.transactionsSupported !== 'boolean' || !reasons(data.blockingReasons)
    || !Array.isArray(groups) || groups.some((group) => !group || !text(group.id))
    || !unique(groups.map(({ id }) => id))
    || !unique(workspace.selectedCourses.map(({ id }) => id)) || !unique(workspace.courses.map(({ id }) => id))) invalid();

  const selected = workspace.selectedCourses.find(({ id }) => id === courseId);
  const eligible = workspace.courses.find(({ id }) => id === courseId);
  if ((!selected && !eligible) || course.selected !== Boolean(selected)
    || (selected && (course.code !== selected.code || course.name !== selected.name))
    || (eligible && (course.code !== eligible.code || course.name !== eligible.name || eligible.selected !== course.selected))
    || workspace.courses.some((item) => item.selected !== workspace.selectedCourses.some(({ id }) => id === item.id)
      || (item.canAdd && (item.selected || !workspace.draft.canAdd)))) invalid();

  const editable = data.transactionsSupported && workspace.draft.status === 'Draft' && text(workspace.draft.id)
    && count(workspace.draft.version) && workspace.draft.version < Number.MAX_SAFE_INTEGER && course.selected;
  for (const group of groups) {
    if (!(group.type === null || TYPES.includes(group.type)) || !(group.groupNumber === null || positive(group.groupNumber))
      || !(group.lectureGroup === null || positive(group.lectureGroup))
      || !Array.isArray(group.sessions) || group.sessions.some((session) => !session || typeof session !== 'object' || Array.isArray(session)
        || ['day', 'startTime', 'endTime', 'room'].some((key) => !primitive(session[key])))
      || !(group.maxCapacity === null || positive(group.maxCapacity))
      || [group.assignedCount, group.remainingCapacity].some((value) => !(value === null || count(value)))
      || !text(group.definitionToken) || typeof group.assigned !== 'boolean'
      || !(group.currentSlotId === null || text(group.currentSlotId))
      || ['canAssign', 'canChange', 'canRemove'].some((key) => typeof group[key] !== 'boolean')
      || !reasons(group.blockingReasons) || !reasons(group.removalBlockingReasons)) invalid();

    const componentValid = validComponent(group);
    const sessionsValid = validSessions(group.sessions);
    const countersValid = validCounters(group);
    // Diagnostic fields are display-only; incomplete counters can never authorize a seat update.
    if ((!componentValid || !sessionsValid || !countersValid)
      && (group.canAssign || group.canChange || group.blockingReasons.length === 0)) invalid();
    if (!countersValid && (group.canRemove || (group.remainingCapacity !== null
      && !(group.assigned && group.assignedCount === 0 && group.remainingCapacity === group.maxCapacity)))) invalid();
    const assigned = groups.filter((item) => item.type === group.type && item.assigned);
    const currentId = assigned.length === 1 ? assigned[0].id : null;
    if ((group.type !== null ? group.currentSlotId !== currentId
      : group.currentSlotId !== null && !assigned.some(({ id }) => id === group.currentSlotId))
      || (group.assigned && !course.selected)) invalid();

    if (group.canAssign || group.canChange) {
      if (!editable || data.blockingReasons.length || group.blockingReasons.length || group.assigned
        || !course.requiredTypes.includes(group.type) || !(group.remainingCapacity > 0)
        || assigned.length > 1 || group.canAssign !== (currentId === null) || group.canChange !== (currentId !== null)
        || (group.canChange && (!validComponent(assigned[0]) || !validCounters(assigned[0]) || !validSessions(assigned[0].sessions)))
        || (group.type !== 'Lecture' && course.requiredTypes.includes('Lecture') && group.lectureGroup === null)
        || (group.lectureGroup !== null && !groups.some((parent) => parent.type === 'Lecture'
          && parent.assigned && parent.groupNumber === group.lectureGroup
          && validComponent(parent) && validCounters(parent) && validSessions(parent.sessions)))
        || (group.type === 'Lecture' && groups.some((child) => child.assigned && child.type !== 'Lecture'
          && (child.type === null || child.lectureGroup === null || child.lectureGroup !== group.groupNumber)))) invalid();
    } else if (!group.assigned && group.blockingReasons.length === 0 && data.blockingReasons.length === 0) invalid();
    if (group.canRemove && (!editable || !group.assigned || !componentValid || !countersValid || group.removalBlockingReasons.length
      || (group.type === 'Lecture' && groups.some((child) => child.assigned && child.type !== 'Lecture'
        && (child.type === null || child.lectureGroup === group.groupNumber
          || (child.lectureGroup === null && course.requiredTypes.includes('Lecture'))))))) invalid();
    if (group.assigned && !group.canRemove && group.removalBlockingReasons.length === 0) invalid();
  }
  if (selected && selected.assignedSlotCount !== groups.filter(({ assigned }) => assigned).length) invalid();
  return data;
}

// Req 75: previewing never selects a course or creates a schedule.
export async function getStudentCourseSlots(_user, studentId, courseId, termId, options) {
  const query = new URLSearchParams({ termId });
  return validateSlotAssignments(await request(`${pathFor(studentId, courseId)}?${query}`, {
    method: 'GET', signal: options?.signal,
  }), studentId, courseId, termId);
}

async function mutate(studentId, courseId, method, { termId, version, slotId, definitionToken, currentSlotId }, options) {
  if (!count(version) || version >= Number.MAX_SAFE_INTEGER || !text(slotId) || !text(definitionToken)
    || (method === 'PATCH' && (!text(currentSlotId) || currentSlotId === slotId))) {
    throw new ApiError('Reload course slots before changing this assignment.', 400);
  }
  const data = validateSlotAssignments(await request(pathFor(studentId, courseId), {
    method, body: { termId, version, slotId, definitionToken, ...(method === 'PATCH' ? { currentSlotId } : {}) }, signal: options?.signal,
  }), studentId, courseId, termId);
  const group = data.groups.find(({ id }) => id === slotId);
  if (!data.course.selected || data.workspace.draft.version <= version || !group
    || group.assigned !== (method !== 'DELETE')
    || (method === 'PATCH' && data.groups.some((item) => item.id === currentSlotId && item.assigned))) invalid();
  return data;
}

// Req 76-78: each request changes just one whole weekly component group.
export function assignStudentCourseSlot(_user, studentId, courseId, body, options) {
  return mutate(studentId, courseId, 'POST', body, options);
}

export function changeStudentCourseSlot(_user, studentId, courseId, body, options) {
  return mutate(studentId, courseId, 'PATCH', body, options);
}

export function removeStudentCourseSlot(_user, studentId, courseId, body, options) {
  return mutate(studentId, courseId, 'DELETE', body, options);
}
