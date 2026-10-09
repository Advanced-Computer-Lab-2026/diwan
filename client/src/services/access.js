export const ROLE_LABELS = Object.freeze({
  'normal-student': 'Normal Student',
  'advising-student': 'Advising Student',
  advisor: 'Advisor',
  coordinator: 'Coordinator',
  administrator: 'Administrator',
});

export function canViewStudentDirectory(user) {
  return user?.role === 'advisor' || user?.role === 'coordinator';
}

export function canViewAcademicHistory(user, studentId) {
  return canViewStudentDirectory(user) || (
    user?.role === 'advising-student' &&
    typeof studentId === 'string' &&
    studentId.length > 0 &&
    user.studentId === studentId
  );
}

export function canManageCourseOfferings(user) {
  return user?.role === 'administrator';
}
