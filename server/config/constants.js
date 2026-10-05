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

export const SEASONS = Object.freeze(['Winter', 'Spring', 'Summer']);

// "2026/2027": Winter 2026, Spring 2027 and Summer 2027 all belong to it.
export const ACADEMIC_YEAR_PATTERN = /^20\d{2}\/20\d{2}$/;

// Deadlines are compared by calendar day in this timezone, not by server clock time.
export const UNIVERSITY_TIMEZONE = 'Africa/Cairo';

export const COURSE_TYPES = Object.freeze({
  CORE: 'core',
  ELECTIVE: 'elective',
  HUMA: 'huma',
});

// "CSEN 301", "AS 102", "CSEN 1001". Some curriculum codes end in a lowercase letter (CHEMp, PHYSt).
export const COURSE_CODE_PATTERN = /^[A-Za-z]{2,5} \d{3,4}$/;

export const SEMESTER_RANGE = Object.freeze({ MIN: 1, MAX: 10 });

// GUC grading scale: 0.7 is the best GPA and 5.0 the worst.
export const GPA_RANGE = Object.freeze({ MIN: 0.7, MAX: 5.0 });

export const STAFF_EMAIL_PATTERN = /^[^\s@]+@guc\.edu\.eg$/i;
export const STUDENT_EMAIL_PATTERN = /^[^\s@]+@student\.guc\.edu\.eg$/i;

// The spec says "XX-XXXX" but its own example (64-12345) has five digits, so accept both.
export const STUDENT_ID_PATTERN = /^\d{2}-\d{4,5}$/;
