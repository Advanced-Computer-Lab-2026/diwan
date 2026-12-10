export const ROLE_LABELS = Object.freeze({
  'normal-student': 'Normal Student',
  'advising-student': 'Advising Student',
  advisor: 'Advisor',
  coordinator: 'Coordinator',
  administrator: 'Administrator',
});

export function canViewStudentDirectory(user) {
  return ['administrator', 'advisor', 'coordinator'].includes(user?.role);
}

export function canViewStudentDetails(user) {
  return ['administrator', 'advisor', 'coordinator'].includes(user?.role);
}

export function canViewWallet(user) {
  return user?.role === 'advising-student';
}

export function canViewAcademicHistory(user, studentId) {
  return ['advisor', 'coordinator'].includes(user?.role) || (
    user?.role === 'advising-student' &&
    typeof studentId === 'string' &&
    studentId.length > 0 &&
    user.studentId === studentId
  );
}

export function canManageCourseOfferings(user) {
  return user?.role === 'administrator';
}

export function canViewScheduleActivity(user) {
  return ['coordinator', 'administrator'].includes(user?.role);
}

export function canViewWorkflowDashboard(user) {
  return user?.role === 'coordinator';
}

export function canUseGpaCalculator(user) {
  return ['normal-student', 'advising-student'].includes(user?.role);
}

// Sprint 3: students compare majors and ask to change theirs
export function canRequestMajorChange(user) {
  return ['normal-student', 'advising-student'].includes(user?.role);
}

// Sprint 3: advising students book their advisor's office hours
export function canBookOfficeHours(user) {
  return user?.role === 'advising-student';
}
