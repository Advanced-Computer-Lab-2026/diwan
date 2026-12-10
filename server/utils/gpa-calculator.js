import { getAllowance } from './credit-hours.js';
import { isProbationGpa } from './probation.js';

// GUC grade scale: 0.7 is the best grade, 5.0 a fail
export const GPA_GRADES = Object.freeze([
  { grade: 0.7, letter: 'A+' },
  { grade: 1.0, letter: 'A' },
  { grade: 1.3, letter: 'A-' },
  { grade: 1.7, letter: 'B+' },
  { grade: 2.0, letter: 'B' },
  { grade: 2.3, letter: 'B-' },
  { grade: 2.7, letter: 'C+' },
  { grade: 3.0, letter: 'C' },
  { grade: 3.3, letter: 'C-' },
  { grade: 3.7, letter: 'D+' },
  { grade: 4.0, letter: 'D' },
  { grade: 5.0, letter: 'F' },
]);
export const GPA_GRADE_VALUES = Object.freeze(GPA_GRADES.map(({ grade }) => grade));

const LETTER_GRADES = new Map(GPA_GRADES.map(({ grade, letter }) => [letter, grade]));

// A recorded grade is stored as text, either "2.3" or "B-"; null when it is neither
export const parseGrade = (value) => {
  if (value == null) return null;
  const text = String(value).trim().toUpperCase();
  if (LETTER_GRADES.has(text)) return LETTER_GRADES.get(text);
  const number = Number(text);
  return text !== '' && Number.isFinite(number) && number >= 0.7 && number <= 5 ? number : null;
};

const roundGpa = (value) => Math.round(value * 100) / 100;

// Sprint 3 GPA calculator: the stored GPA is entered by an Administrator (req 118), so the projection
// starts from it instead of recomputing it from the transcript. It covers `baseHours`: the completed
// hours plus the hours of courses whose latest result is a fail.
export const getBaseHours = ({ completedHours, courses }) =>
  (completedHours ?? 0) + courses.filter((course) => course.previousGrade != null).reduce((sum, course) => sum + course.creditHours, 0);

// Decision: a retaken failed course replaces its old grade; any other course adds its hours.
// `courses` are the student's plannable courses ({ id, creditHours, previousGrade }), `selections`
// the chosen { courseId, grade } pairs. Returns null when the student has no GPA to start from.
export const projectGpa = ({ gpa, completedHours, courses, selections }) => {
  const byId = new Map(courses.map((course) => [course.id, course]));
  const baseHours = getBaseHours({ completedHours, courses });
  if (gpa == null && baseHours > 0) return null;

  let points = gpa == null ? 0 : gpa * baseHours;
  let hours = baseHours;
  for (const { courseId, grade } of selections) {
    const course = byId.get(courseId);
    if (!course) throw new Error(`Unknown course ${courseId}`);
    if (course.previousGrade != null) {
      points += (grade - course.previousGrade) * course.creditHours;
    } else {
      points += grade * course.creditHours;
      hours += course.creditHours;
    }
  }
  if (hours === 0) return null;
  // Clamped because the stored GPA and the recorded grades are entered separately
  return Math.min(5, Math.max(0.7, roundGpa(points / hours)));
};

const standingOf = (gpa) => (gpa == null ? null : isProbationGpa(gpa) ? 'Probation' : 'Good');

// The outcome the page shows: GPA, standing and next semester's allowance, now and projected,
// plus the advising reasons that do not depend on the GPA
export const summarizeProjection = ({ student, projectedGpa }) => {
  const nextSemester = student.currentSemester + 1;
  const otherAdvisingReasons = student.studentType === 'Advising'
    ? (student.advisingReasons ?? []).filter((reason) => reason !== 'probation')
    : [];
  return {
    current: {
      gpa: student.gpa ?? null,
      standing: standingOf(student.gpa),
      allowance: student.gpa == null ? null : getAllowance({ currentSemester: nextSemester, gpa: student.gpa }),
    },
    projected: {
      gpa: projectedGpa,
      standing: standingOf(projectedGpa),
      allowance: projectedGpa == null ? null : getAllowance({ currentSemester: nextSemester, gpa: projectedGpa }),
    },
    nextSemester,
    otherAdvisingReasons,
  };
};
