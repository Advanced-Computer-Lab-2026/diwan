import { ApiError, request } from './api.js';

const SEASONS = ['Winter', 'Spring', 'Summer'];

function isCourseReference(course) {
  return course && ['id', 'code', 'name'].every((key) => typeof course[key] === 'string' && course[key].trim());
}

function isReasons(reasons) {
  return Array.isArray(reasons) && reasons.every((reason) => typeof reason === 'string' && reason.trim());
}

export function validateEligibleCourses(data, studentId, termId) {
  const student = data?.student;
  const draft = data?.draft;
  if (student?.studentId !== studentId || typeof student.fullName !== 'string' || !student.fullName.trim()
    || ![null, 'CS', 'DMET'].includes(student.major)
    || !(student.currentSemester === null || (Number.isInteger(student.currentSemester) && student.currentSemester > 0))
    || typeof data.term?.id !== 'string' || data.term.id.toLowerCase() !== termId.toLowerCase()
    || !SEASONS.includes(data.term.season) || typeof data.term.academicYear !== 'string'
    || typeof data.bachelorProjectSelected !== 'boolean'
    || !isReasons(data.unavailableReasons)
    || !isReasons(data.selectionIssues)
    || ((student.major === null || student.currentSemester === null) && data.unavailableReasons.length === 0)
    || !draft || ![null, 'Draft', 'Ready for Student Review', 'Processed'].includes(draft.status)
    || !(draft.id === null || (typeof draft.id === 'string' && draft.id.trim()))
    || !(draft.lastSavedAt === null || (typeof draft.lastSavedAt === 'string'
      && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(draft.lastSavedAt) && Number.isFinite(Date.parse(draft.lastSavedAt))))
    || ['extraCreditHoursRequired', 'activatedExtraCreditHours'].some((key) => !(draft[key] === null || (Number.isFinite(draft[key]) && draft[key] >= 0)))
    || !(draft.extraHoursUnavailableReason === null || (typeof draft.extraHoursUnavailableReason === 'string' && draft.extraHoursUnavailableReason.trim()))
    || typeof draft.canAdd !== 'boolean' || !isReasons(draft.blockingReasons)
    || !(draft.version === null || (Number.isSafeInteger(draft.version) && draft.version >= 0))
    || (draft.canAdd && (draft.status !== 'Draft' || draft.version === null || draft.blockingReasons.length > 0))
    || (!draft.canAdd && draft.blockingReasons.length === 0)
    || typeof draft.canRemove !== 'boolean' || !isReasons(draft.removalBlockingReasons)
    || draft.canRemove !== (draft.status === 'Draft' && draft.version !== null && draft.version < Number.MAX_SAFE_INTEGER && draft.removalBlockingReasons.length === 0)
    || (!draft.canRemove && draft.removalBlockingReasons.length === 0)
    || ['selectedCreditHours', 'allowedCreditHours', 'remainingCreditHours'].some((key) => !(draft[key] === null || Number.isFinite(draft[key])))
    || !Array.isArray(data.selectedCourses) || data.selectedCourses.some((course) => !course
      || typeof course.id !== 'string' || !course.id.trim()
      || ['code', 'name'].some((key) => !(course[key] === null || (typeof course[key] === 'string' && course[key].trim())))
      || !(course.creditHours === null || (Number.isFinite(course.creditHours) && course.creditHours >= 0))
      || typeof course.explicitlySelected !== 'boolean'
      || !Number.isSafeInteger(course.assignedSlotCount) || course.assignedSlotCount < 0
      || ![true, false, null].includes(course.mandatory)
      || typeof course.canRemove !== 'boolean' || !isReasons(course.blockingReasons)
      || (course.canRemove && (!draft.canRemove || course.mandatory !== false || course.blockingReasons.length > 0))
      || (!course.canRemove && course.blockingReasons.length === 0))
    || !Array.isArray(data.courses) || data.courses.some((course) => !isCourseReference(course)
      || typeof course.offeringId !== 'string' || !course.offeringId.trim()
      || !Number.isFinite(course.creditHours) || course.creditHours < 0
      || !['core', 'huma', 'elective'].includes(course.type)
      || !Number.isInteger(course.plannedSemester) || course.plannedSemester < 1
      || !Array.isArray(course.offeringSeasons) || course.offeringSeasons.some((season) => !SEASONS.includes(season))
      || !Array.isArray(course.prerequisites) || !course.prerequisites.every(isCourseReference)
      || typeof course.selected !== 'boolean' || typeof course.requiresExtraHours !== 'boolean'
      || typeof course.canAdd !== 'boolean' || !isReasons(course.blockingReasons))) {
    throw new ApiError('The server returned an invalid eligible-courses record.', 502);
  }
  return data;
}

export async function getStudentEligibleCourses(_user, studentId, termId, options) {
  return validateEligibleCourses(await request(`/eligible-courses/students/${encodeURIComponent(studentId)}?termId=${encodeURIComponent(termId)}`, {
    method: 'GET', signal: options?.signal,
  }), studentId, termId);
}

export async function addStudentDraftCourse(_user, studentId, { termId, courseId, version }, options) {
  if (!Number.isSafeInteger(version) || version < 0 || version >= Number.MAX_SAFE_INTEGER) throw new ApiError('An existing draft version is required to add a course.', 400);
  return validateEligibleCourses(await request(`/schedules/students/${encodeURIComponent(studentId)}/courses`, {
    method: 'POST', body: { termId, courseId, version }, signal: options?.signal,
  }), studentId, termId);
}

export async function removeStudentDraftCourse(_user, studentId, { termId, courseId, version }, options) {
  if (!Number.isSafeInteger(version) || version < 0 || version >= Number.MAX_SAFE_INTEGER) throw new ApiError('An existing draft version is required to remove a course.', 400);
  return validateEligibleCourses(await request(`/schedules/students/${encodeURIComponent(studentId)}/courses`, {
    method: 'DELETE', body: { termId, courseId, version }, signal: options?.signal,
  }), studentId, termId);
}
