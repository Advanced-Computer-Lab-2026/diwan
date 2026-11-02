// Req 59: standard credit-hour allowance by current semester
const STANDARD_ALLOWANCE = [
  { fromSemester: 8, hours: 24 },
  { fromSemester: 7, hours: 28 },
  { fromSemester: 5, hours: 30 },
  { fromSemester: 3, hours: 34 },
];

export const getStandardAllowance = (semester) =>
  STANDARD_ALLOWANCE.find(({ fromSemester }) => semester >= fromSemester)?.hours ?? null;

// Probation students get 25% fewer hours, rounded up (GPA 3.70 or above on the GUC scale)
export const getAllowance = ({ currentSemester, gpa }) => {
  const standard = getStandardAllowance(currentSemester);
  if (standard == null) return null;
  return gpa != null && gpa >= 3.7 ? Math.ceil(standard * 0.75) : standard;
};
