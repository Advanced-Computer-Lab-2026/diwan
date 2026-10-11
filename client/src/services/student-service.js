import { ApiError, request } from './api.js';

export const STUDENT_FILTERS = Object.freeze({
  studentType: 'Student type', advisor: 'Assigned advisor', major: 'Major',
  currentSemester: 'Current semester', academicStanding: 'Academic standing',
  workflowStatus: 'Workflow status', blockingStep: 'Blocking step', accountStatus: 'Account status',
  advisingReason: 'Advising reason', pendingRequestType: 'Pending request type',
});

export function studentQuery(params) {
  const query = new URLSearchParams();
  for (const key of ['q', ...Object.keys(STUDENT_FILTERS)]) {
    const value = params.get(key);
    if (value) query.set(key, value);
  }
  const page = params.get('page');
  query.set('page', /^[1-9]\d*$/.test(page ?? '') && Number.isSafeInteger(Number(page)) ? page : '1');
  return query;
}

export function safeResultsUrl(value) {
  if (typeof value !== 'string') return '/students';
  try {
    const url = new URL(value, 'https://diwan.invalid');
    if (url.origin !== 'https://diwan.invalid' || url.pathname !== '/students' || !value.startsWith('/students')) return '/students';
    return `/students?${studentQuery(url.searchParams)}`;
  } catch { return '/students'; }
}

export function withResultsUrl(path, returnTo) {
  return `${path}?${new URLSearchParams({ returnTo: safeResultsUrl(returnTo) })}`;
}

function validateStudent(student) {
  if (!student || ['id', 'studentId', 'fullName', 'email'].some((key) => typeof student[key] !== 'string')
    || !['Normal', 'Advising'].includes(student.studentType)) {
    throw new ApiError('The server returned an invalid student record.', 502);
  }
  return student;
}

export async function getStudents(_user, query, options) {
  const data = await request(`/students?${studentQuery(new URLSearchParams(query))}`, options);
  if (!Array.isArray(data.students) || !Number.isInteger(data.total) || data.total < 0
    || !Number.isInteger(data.page) || data.page < 1 || data.pageSize !== 25
    || Object.keys(STUDENT_FILTERS).some((key) => !Array.isArray(data.filterOptions?.[key])
      || data.filterOptions[key][0]?.value !== ''
      || data.filterOptions[key].some((option) => typeof option.value !== 'string' || typeof option.label !== 'string'))) {
    throw new ApiError('The server returned an invalid student directory.', 502);
  }
  data.students.forEach(validateStudent);
  return data;
}

export async function getStudent(_user, studentId, options) {
  const data = await request(`/students/${encodeURIComponent(studentId)}`, options);
  validateStudent(data.student);
  if (data.student.studentId !== studentId) throw new ApiError('The returned student does not match this request.', 502);
  return data;
}

export async function getAcademicTarget(user, studentId, options) {
  if (user.role === 'advising-student' && user.studentId === studentId) return { student: user };
  const data = await getStudent(user, studentId, options);
  if (data.student.studentType !== 'Advising') throw new ApiError('Academic access is limited to advising students.', 403);
  return data;
}

export function advisorLabel(student) {
  return student.studentType === 'Normal' ? 'Not applicable' : student.advisor?.fullName ?? 'Unassigned';
}

export function cairoTimestamp(value) {
  if (!value || !Number.isFinite(new Date(value).getTime())) return 'Not available';
  return `${new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))} (Africa/Cairo)`;
}
