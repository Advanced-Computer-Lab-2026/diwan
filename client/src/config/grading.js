// GUC Study and Examination Regulations, grading table on pages 12-13.
export const GRADE_SCALE = Object.freeze([
  { grade: 'A+', numericGrade: 0.7, standing: 'Excellent' },
  { grade: 'A', numericGrade: 1.0, standing: 'Excellent' },
  { grade: 'A-', numericGrade: 1.3, standing: 'Excellent' },
  { grade: 'B+', numericGrade: 1.7, standing: 'Very Good' },
  { grade: 'B', numericGrade: 2.0, standing: 'Very Good' },
  { grade: 'B-', numericGrade: 2.3, standing: 'Very Good' },
  { grade: 'C+', numericGrade: 2.7, standing: 'Good' },
  { grade: 'C', numericGrade: 3.0, standing: 'Good' },
  { grade: 'C-', numericGrade: 3.3, standing: 'Good' },
  { grade: 'D+', numericGrade: 3.7, standing: 'Satisfactory' },
  { grade: 'D', numericGrade: 4.0, standing: 'Satisfactory' },
  { grade: 'F', numericGrade: 5.0, standing: 'Fail' },
].map(Object.freeze));

export function getGradeDetails(grade) {
  return GRADE_SCALE.find((entry) => entry.grade === grade) ?? null;
}
