import { GRADE_SCALE, getGradeDetails } from '../config/grading.js';

const SEASON_ORDER = ['Winter', 'Spring', 'Summer', 'Makeup 1', 'Makeup 2'];
const GRADED_RESULTS = ['passed', 'failed'];

const startYear = (academicYear) => Number.parseInt(String(academicYear).slice(0, 4), 10);

// A recorded grade is a GUC numeric grade ("2.3") or a letter ("B-"); returns its scale entry or null
export function gradeDetails(grade) {
  if (grade == null || grade === '') return null;
  const numeric = Number(grade);
  if (Number.isFinite(numeric)) return GRADE_SCALE.find((entry) => entry.numericGrade === numeric) ?? { grade: null, numericGrade: numeric, standing: null };
  return getGradeDetails(String(grade).trim().toUpperCase());
}

const graded = (courses) => courses
  .filter((course) => GRADED_RESULTS.includes(course.result))
  .map((course) => ({ course, details: gradeDetails(course.grade) }))
  .filter(({ details, course }) => details && course.creditHours > 0);

// Credit-hour weighted average on the GUC scale (0.7 best, 5.0 worst); null when nothing is graded
export function weightedGpa(courses) {
  const items = graded(courses);
  const hours = items.reduce((total, { course }) => total + course.creditHours, 0);
  if (!hours) return null;
  const points = items.reduce((total, { course, details }) => total + course.creditHours * details.numericGrade, 0);
  return Math.round((points / hours) * 100) / 100;
}

export const passedHours = (courses) => courses
  .filter((course) => course.result === 'passed')
  .reduce((total, course) => total + course.creditHours, 0);

// Cumulative GPA at the end of an academic year: every graded course up to that year,
// counting only the latest attempt of a repeated course.
export function cumulativeGpa(transcripts, academicYear) {
  const latest = new Map();
  const terms = transcripts
    .filter((year) => startYear(year.academicYear) <= startYear(academicYear))
    .flatMap((year) => year.terms.map((term) => ({ ...term, academicYear: year.academicYear })))
    .sort((a, b) => startYear(a.academicYear) - startYear(b.academicYear) || SEASON_ORDER.indexOf(a.season) - SEASON_ORDER.indexOf(b.season));
  for (const term of terms) {
    for (const course of term.courses) {
      if (GRADED_RESULTS.includes(course.result) && gradeDetails(course.grade)) latest.set(course.code ?? course.id, course);
    }
  }
  return weightedGpa([...latest.values()]);
}

export const formatGpa = (gpa) => (gpa == null ? 'Not available' : gpa.toFixed(2));

const RESULT_LABELS = { passed: 'Passed', failed: 'Failed', unattended: 'Unattended', current: 'Current' };

export const resultLabel = (result) => RESULT_LABELS[result] ?? result ?? 'Not recorded';

// Same letter shown on the transcript screen and in the PDF download
export function letterGrade(course) {
  if (course.result === 'current') return 'In progress';
  if (course.result === 'unattended') return 'Unattended';
  return gradeDetails(course.grade)?.grade ?? course.grade ?? 'Not recorded';
}

// Numeric grade only for graded results; otherwise an en dash like the on-screen transcript
export function numericGrade(course) {
  const details = gradeDetails(course.grade);
  return details && ['passed', 'failed'].includes(course.result) ? details.numericGrade.toFixed(1) : '–';
}
