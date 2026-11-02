// Req 118: cumulative GPA history, by student ID. yearsAgo 1 is the academic year before the seeded
// Winter term's. Each student's latest semester matches their current GPA in users.js.
export const semesterGpas = [
  // Spring was their first probation semester. Recording Summer with 3.70 or above emails the warning
  // to this team member's real inbox, live in the demo.
  { studentId: '61-18102', yearsAgo: 1, season: 'Winter', gpa: 3.4 },
  { studentId: '61-18102', yearsAgo: 1, season: 'Spring', gpa: 3.75 },
  // Two probation semesters in a row: already warned
  { studentId: '61-10561', yearsAgo: 1, season: 'Spring', gpa: 3.8 },
  { studentId: '61-10561', yearsAgo: 1, season: 'Summer', gpa: 3.9, warned: true },
  // Good standing
  { studentId: '58-18101', yearsAgo: 1, season: 'Spring', gpa: 2.5 },
  { studentId: '58-18101', yearsAgo: 1, season: 'Summer', gpa: 2.3 },
];
