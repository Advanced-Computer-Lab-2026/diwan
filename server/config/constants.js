// Shared domain constants. Import from here instead of repeating string literals.

export const ROLES = Object.freeze({
  STUDENT: 'student',
  ADVISOR: 'advisor',
  COORDINATOR: 'coordinator',
  ADMIN: 'admin',
});

export const STAFF_ROLES = Object.freeze([ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMIN]);

export const STUDENT_TYPES = Object.freeze({
  NORMAL: 'normal',
  ADVISING: 'advising',
});

export const MAJORS = Object.freeze(['CSEN', 'DMET']);

export const ACADEMIC_STANDINGS = Object.freeze({
  GOOD: 'good',
  PROBATION: 'probation',
});

// GUC grading scale: 0.7 is the best GPA and 5.0 the worst.
export const GPA_RANGE = Object.freeze({ MIN: 0.7, MAX: 5.0 });

export const STAFF_EMAIL_PATTERN = /^[^\s@]+@guc\.edu\.eg$/i;
export const STUDENT_EMAIL_PATTERN = /^[^\s@]+@student\.guc\.edu\.eg$/i;

export const ADVISING_REASONS = Object.freeze({
  PROBATION: 'probation',
  GRADUATION_CHECK: 'graduation_check',
  GENERAL: 'general',
});

export const PREFERENCE_KINDS = Object.freeze([
  'preferred_day',
  'avoided_day',
  'day_off',
  'preferred_time',
  'avoided_time',
  'preferred_group',
]);

// GUC teaching days run Saturday through Thursday; Friday is not a teaching day.
export const PREFERENCE_DAYS = Object.freeze([
  'Saturday',
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
]);

// The spec says "XX-XXXX" but its own example (64-12345) has five digits, so accept both.
export const STUDENT_ID_PATTERN = /^\d{2}-\d{4,5}$/;
