// Req 59: standard credit-hour allowance by current semester
const STANDARD_ALLOWANCE = [
  { fromSemester: 8, hours: 24 },
  { fromSemester: 7, hours: 28 },
  { fromSemester: 5, hours: 30 },
  { fromSemester: 3, hours: 34 },
];

export const getStandardAllowance = (semester) => {
  if (!Number.isInteger(semester) || semester < 3) return null;
  return STANDARD_ALLOWANCE.find(({ fromSemester }) => semester >= fromSemester).hours;
};

export const getAllowanceIssues = (student) => {
  const issues = [];
  const semester = student?.currentSemester;
  if (!Number.isInteger(semester) || semester < 1) {
    issues.push('A positive integer current semester is required.');
  } else if (getStandardAllowance(semester) === null) {
    issues.push('The credit-hour allowance for semesters 1-2 is not specified.');
  }
  const gpa = student?.gpa;
  // Req 73: preserve the stricter missing-GPA rejection, unlike the example template.
  if (!Number.isFinite(gpa) || gpa < 0.7 || gpa > 5) {
    issues.push('A finite GPA between 0.7 and 5 is required to determine the credit-hour allowance.');
  }
  return issues;
};

// Probation students get 25% fewer hours, rounded up (GPA 3.70 or above on the GUC scale).
export const getAllowance = (student) => {
  if (getAllowanceIssues(student).length > 0) return null;
  const standard = getStandardAllowance(student.currentSemester);
  return student.gpa >= 3.7 ? Math.ceil(standard * 0.75) : standard;
};

// Req 73: required hours describe a shortfall, not an activated entitlement.
export const getExtraHoursRequirement = ({ selectedCreditHours, allowedCreditHours, bachelorProjectSelected }) => {
  if (!Number.isFinite(selectedCreditHours) || selectedCreditHours < 0) return null;
  if (bachelorProjectSelected) return selectedCreditHours;
  if (!Number.isFinite(allowedCreditHours) || allowedCreditHours < 0) return null;
  return Math.max(0, selectedCreditHours - allowedCreditHours);
};
