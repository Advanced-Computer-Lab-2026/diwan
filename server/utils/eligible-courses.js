import { bachelorCompanions } from './bachelor-project.js';
import { latestCourseRecords } from './mandatory-courses.js';

export const getEligibleCourses = ({
  student, term, courses, offerings, records, selectedCourseIds = [], bachelorProjectSelected = false,
}) => {
  const idOf = (id) => {
    if (typeof id?.toHexString === 'function') return id.toHexString();
    return typeof id === 'string' && id.trim() ? id : null;
  };
  const hasSummary = (course) => idOf(course?._id) &&
    typeof course.code === 'string' && course.code.trim() &&
    typeof course.name === 'string' && course.name.trim();
  const seasons = ['Winter', 'Spring', 'Summer'];
  const unavailableReasons = [];
  if (!['CS', 'DMET'].includes(student?.major)) {
    unavailableReasons.push('A declared CS or DMET major is required.');
  }
  if (!Number.isInteger(student?.currentSemester) || student.currentSemester < 1) {
    unavailableReasons.push('A positive integer current semester is required.');
  }
  if (!idOf(term?._id) || !seasons.includes(term?.season)) {
    unavailableReasons.push('A selected Winter, Spring or Summer term is required.');
  }
  if (unavailableReasons.length > 0) return { courses: [], unavailableReasons };

  const catalogue = new Map(courses.filter((course) => idOf(course?._id))
    .map((course) => [idOf(course._id), course]));
  const selectedIds = new Set(selectedCourseIds.map(idOf).filter(Boolean));
  // Preserve unresolved selections so the shared project policy can report them.
  const selectedCourses = selectedCourseIds.map((id) => catalogue.get(idOf(id)) ?? null);
  if (bachelorProjectSelected) {
    unavailableReasons.push(...bachelorCompanions(selectedCourses).issues);
    if (unavailableReasons.length > 0) return { courses: [], unavailableReasons };
  }

  const latest = new Map(latestCourseRecords(records.filter((record) => record && idOf(record.courseId)))
    .map((record) => [idOf(record.courseId), record]));
  const offered = new Map();
  for (const offering of offerings) {
    if (idOf(offering?._id) && offering.isPublished === true &&
        idOf(offering.termId) === idOf(term._id) && Array.isArray(offering.eligibleGroups) &&
        offering.eligibleGroups.some((group) => group?.major === student.major &&
          group.semester === student.currentSemester)) {
      offered.set(idOf(offering.courseId), offering);
    }
  }

  const eligible = [];
  for (const [id, course] of catalogue) {
    if (!hasSummary(course) || !Number.isFinite(course.creditHours) || course.creditHours < 0 ||
        !['core', 'elective', 'huma'].includes(course.type)) continue;
    const plan = Array.isArray(course.studyPlan)
      ? course.studyPlan.find((entry) => entry?.major === student.major) : null;
    if (!Number.isInteger(plan?.semester) || plan.semester < 1 || plan.semester > 10 ||
        plan.semester > student.currentSemester) continue;
    if (!Array.isArray(course.offeringSeasons) || !course.offeringSeasons.includes(term.season) ||
        !course.offeringSeasons.every((season) => seasons.includes(season))) continue;
    const offering = offered.get(id);
    if (!offering || (latest.has(id) && latest.get(id).result !== 'current')) continue;
    if (!Array.isArray(course.prerequisites)) continue;
    const prerequisites = course.prerequisites.map((ref) => catalogue.get(idOf(ref)));
    if (!prerequisites.every((prerequisite) => hasSummary(prerequisite) &&
        latest.get(idOf(prerequisite._id))?.result === 'passed')) continue;

    const companions = bachelorProjectSelected ? bachelorCompanions([...selectedCourses, course]) : null;
    if (companions?.issues.length > 0) continue;
    eligible.push({
      id,
      offeringId: idOf(offering._id),
      code: course.code,
      name: course.name,
      creditHours: course.creditHours,
      type: course.type,
      plannedSemester: plan.semester,
      offeringSeasons: [...course.offeringSeasons],
      prerequisites: prerequisites.map((prerequisite) => ({
        id: idOf(prerequisite._id), code: prerequisite.code, name: prerequisite.name,
      })),
      selected: selectedIds.has(id),
      requiresExtraHours: companions?.requiresExtraHours ?? false,
    });
  }

  eligible.sort((left, right) => left.code.toUpperCase().localeCompare(right.code.toUpperCase()) ||
    left.id.localeCompare(right.id));
  return { courses: eligible, unavailableReasons };
};
