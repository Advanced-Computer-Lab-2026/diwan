import { ApiError, request } from './api.js';

function isCourse(course) {
  return course && ['id', 'code', 'name'].every((key) => typeof course[key] === 'string');
}

function validateBachelorProject(data, studentId) {
  const eligibility = data?.eligibility;
  if (data?.student?.studentId !== studentId || typeof data.student.fullName !== 'string'
    || typeof eligibility?.eligible !== 'boolean'
    || !Array.isArray(eligibility.reasons) || eligibility.reasons.some((reason) => typeof reason !== 'string')
    || ['failedCourses', 'incompleteCourses', 'englishIncomplete'].some((key) => !Array.isArray(eligibility[key]) || !eligibility[key].every(isCourse))
    || !Array.isArray(data.terms) || data.terms.some((term) => !term
      || typeof term.id !== 'string' || !['Winter', 'Spring'].includes(term.season) || typeof term.academicYear !== 'string'
      || ![null, 'Draft', 'Ready for Student Review', 'Processed'].includes(term.status)
      || !(term.version === null || (Number.isInteger(term.version) && term.version >= 0))
      || typeof term.selected !== 'boolean' || typeof term.canEdit !== 'boolean'
      || (term.selectionIssue !== undefined && typeof term.selectionIssue !== 'string')
      || !(term.advisingDeadline === null || typeof term.advisingDeadline === 'string')
      || !(term.selectedAt === null || typeof term.selectedAt === 'string')
      || !Array.isArray(term.companions?.courses) || term.companions.courses.some((course) => !isCourse(course)
        || !(course.creditHours === null || (Number.isFinite(course.creditHours) && course.creditHours >= 0)) || typeof course.category !== 'string')
      || ['coreCount', 'humanitiesCount', 'totalCount'].some((key) => !Number.isInteger(term.companions[key]) || term.companions[key] < 0)
      || !Number.isFinite(term.companions.creditHours) || term.companions.creditHours < 0
      || typeof term.companions.requiresExtraHours !== 'boolean'
      || !Array.isArray(term.companions.issues) || term.companions.issues.some((issue) => typeof issue !== 'string'))) {
    throw new ApiError('The server returned an invalid bachelor-project record.', 502);
  }
  return data;
}

export async function getStudentBachelorProject(_user, studentId, options) {
  return validateBachelorProject(await request(`/bachelor-projects/students/${encodeURIComponent(studentId)}`, options), studentId);
}

export async function saveStudentBachelorProject(_user, studentId, { termId, selected, version }, options) {
  return validateBachelorProject(await request(`/bachelor-projects/students/${encodeURIComponent(studentId)}`, {
    ...options, method: 'PUT', body: { termId, selected, version },
  }), studentId);
}
