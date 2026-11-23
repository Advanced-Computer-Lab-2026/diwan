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
  // Three probation semesters in a row: warned after the second (Spring) only, never again
  { studentId: '64-10234', yearsAgo: 1, season: 'Winter', gpa: 3.72 },
  { studentId: '64-10234', yearsAgo: 1, season: 'Spring', gpa: 3.8, warned: true },
  { studentId: '64-10234', yearsAgo: 1, season: 'Summer', gpa: 3.85 },
  // Probation in Winter and Summer but no Spring GPA recorded: the gap breaks the run, so no warning.
  // Recording Spring now does not warn either, because Spring is not the latest semester
  { studentId: '58-10987', yearsAgo: 1, season: 'Winter', gpa: 3.8 },
  { studentId: '58-10987', yearsAgo: 1, season: 'Summer', gpa: 3.75 },
  // Good standing: recording a probation GPA next is only the first probation semester
  { studentId: '64-11872', yearsAgo: 1, season: 'Spring', gpa: 2.6 },
  { studentId: '64-11872', yearsAgo: 1, season: 'Summer', gpa: 2.4 },
  // Good standing
  { studentId: '58-18101', yearsAgo: 1, season: 'Spring', gpa: 2.5 },
  { studentId: '58-18101', yearsAgo: 1, season: 'Summer', gpa: 2.3 },
  // Rania's semester-11 showcase students (latest matches users.js GPA)
  { studentId: '58-18201', yearsAgo: 1, season: 'Winter', gpa: 2.5 },
  { studentId: '58-18201', yearsAgo: 1, season: 'Spring', gpa: 2.4 },
  { studentId: '58-18202', yearsAgo: 1, season: 'Winter', gpa: 2.6 },
  { studentId: '58-18202', yearsAgo: 1, season: 'Spring', gpa: 2.4 },
  { studentId: '58-18203', yearsAgo: 1, season: 'Winter', gpa: 2.5 },
  { studentId: '58-18203', yearsAgo: 1, season: 'Spring', gpa: 2.3 },
  { studentId: '58-18204', yearsAgo: 1, season: 'Winter', gpa: 2.2 },
  { studentId: '58-18204', yearsAgo: 1, season: 'Spring', gpa: 2.1 },
];
