// Req 118: probation is a cumulative GPA of 3.70 or above (GUC scale: 0.7 best, 5.0 worst)
export const PROBATION_GPA = 3.7;
export const SEMESTER_SEASONS = ['Winter', 'Spring', 'Summer'];

export const isProbationGpa = (gpa) => gpa >= PROBATION_GPA;

// Semesters in order: Winter, Spring and Summer of 2025/2026 come before Winter of 2026/2027
export const semesterIndex = ({ academicYear, season }) =>
  Number(String(academicYear).slice(0, 4)) * SEMESTER_SEASONS.length + SEMESTER_SEASONS.indexOf(season);

export const sortBySemester = (records) => [...records].sort((a, b) => semesterIndex(a) - semesterIndex(b));

export const previousSemester = (records, semester) =>
  records.find((record) => semesterIndex(record) === semesterIndex(semester) - 1) ?? null;

export const isLatestSemester = (records, semester) =>
  records.every((record) => semesterIndex(record) <= semesterIndex(semester));

// Probation semesters in a row, ending at `semester`. A semester with no recorded GPA breaks the run
export const probationStreak = (records, semester) => {
  const byIndex = new Map(records.map((record) => [semesterIndex(record), record]));
  let streak = 0;
  for (let index = semesterIndex(semester); byIndex.has(index) && isProbationGpa(byIndex.get(index).gpa); index -= 1) {
    streak += 1;
  }
  return streak;
};

// The warning is due when the saved semester is the student's latest recorded one and exactly their
// second probation semester in a row (a third one in a row does not warn again)
export const isProbationWarningDue = (records, semester) =>
  isLatestSemester(records, semester) && probationStreak(records, semester) === 2;
