import { getAllowance, getAllowanceIssues, getExtraHoursRequirement } from './credit-hours.js';
import { mandatoryCandidates } from './mandatory-courses.js';
import { isAdvisingOpen } from './scheduling-preferences.js';

export const getDraftCoursePolicy = ({
  student, term, schedule, courses, records, courseIds, eligibility, removedCourseIds = [],
}) => {
  const idOf = (id) => {
    if (typeof id?.toHexString === 'function') return id.toHexString();
    return typeof id === 'string' && id.trim() ? id : null;
  };
  const blockingReasons = [...eligibility.unavailableReasons];
  const status = ['Draft', 'Ready for Student Review', 'Processed'].includes(schedule?.status)
    ? schedule.status : null;
  const version = Number.isSafeInteger(schedule?.__v) && schedule.__v >= 0 && schedule.__v < Number.MAX_SAFE_INTEGER ? schedule.__v : null;
  if (!schedule) {
    blockingReasons.push('An existing Draft schedule is required. Create the draft before adding courses.');
  } else {
    if (status === null) blockingReasons.push('The stored schedule status is invalid.');
    else if (status !== 'Draft') blockingReasons.push('Only a Draft schedule can be edited.');
    if (version === null) blockingReasons.push('The stored schedule version must be a non-negative safe integer.');
  }

  const deadline = term?.advisingDeadline;
  if (!(deadline instanceof Date || typeof deadline === 'string') ||
      !Number.isFinite(new Date(deadline).getTime())) {
    blockingReasons.push('A valid advising deadline is required.');
  } else if (!isAdvisingOpen(term)) {
    blockingReasons.push('The advising period is closed.');
  }

  blockingReasons.push(...getAllowanceIssues(student));
  const allowedCreditHours = getAllowance(student);

  const catalogue = new Map(courses.filter((course) => idOf(course?._id))
    .map((course) => [idOf(course._id), course]));
  const selectedIds = new Set(courseIds.map(idOf));
  let selectedCreditHours = 0;
  for (const id of selectedIds) {
    const course = id === null ? null : catalogue.get(id);
    if (!course) {
      blockingReasons.push('Selected courses contain an unknown or unresolved course reference.');
      selectedCreditHours = null;
    } else if (!Number.isFinite(course.creditHours) || course.creditHours < 0) {
      blockingReasons.push('Selected courses contain invalid credit hours.');
      selectedCreditHours = null;
    } else if (selectedCreditHours !== null) {
      selectedCreditHours += course.creditHours;
      if (!Number.isFinite(selectedCreditHours)) {
        blockingReasons.push('Selected courses contain invalid credit hours.');
        selectedCreditHours = null;
      }
    }
  }

  // Keep raw references, including orphans, in the shared latest-record policy.
  for (const record of mandatoryCandidates(records, removedCourseIds)) {
    const id = idOf(record.courseId);
    if (!id || !catalogue.has(id)) {
      blockingReasons.push('Mandatory courses contain an unknown or unresolved course reference.');
    } else if (!selectedIds.has(id)) {
      blockingReasons.push('All mandatory courses must be selected before adding other courses.');
    }
  }
  if (selectedCreditHours !== null && allowedCreditHours !== null && selectedCreditHours >= allowedCreditHours) {
    blockingReasons.push('Selected courses consume all allowed credit hours.');
  }
  if (schedule?.bachelorProject) {
    blockingReasons.push('Bachelor-project companions require approved extra hours and financial settlement. Extra-hours activation is unavailable.');
  }

  const reasons = [...new Set(blockingReasons)];
  const canAdd = reasons.length === 0;
  return {
    draft: {
      status, version, canAdd, blockingReasons: reasons, selectedCreditHours, allowedCreditHours,
      remainingCreditHours: selectedCreditHours !== null && allowedCreditHours !== null
        ? Math.max(0, allowedCreditHours - selectedCreditHours) : null,
      extraCreditHoursRequired: getExtraHoursRequirement({
        selectedCreditHours, allowedCreditHours, bachelorProjectSelected: Boolean(schedule?.bachelorProject),
      }),
      activatedExtraCreditHours: null,
      extraHoursUnavailableReason: 'Extra-hours activation is not integrated.',
    },
    courses: eligibility.courses.map((course) => {
      const courseReasons = [...reasons];
      if (course.selected || selectedIds.has(idOf(course.id))) {
        courseReasons.push('The course is already selected.');
      }
      if (!Number.isFinite(course.creditHours) || course.creditHours < 0) {
        courseReasons.push('The course has invalid credit hours.');
      } else if (selectedCreditHours !== null && allowedCreditHours !== null &&
          selectedCreditHours + course.creditHours > allowedCreditHours) {
        courseReasons.push('Adding the course would exceed the allowed credit hours.');
      }
      const blockingReasons = [...new Set(courseReasons)];
      return { ...course, canAdd: canAdd && blockingReasons.length === 0, blockingReasons };
    }),
  };
};
