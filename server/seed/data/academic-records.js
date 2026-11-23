// Seed academic records. Course codes are resolved to ids in seed.js.
import { courses } from './courses.js';

// Req 103-115: Rania's semester-11 students. Semesters 1-9 of the CS plan plus three Spring
// electives are passed, so the remaining Spring load is exactly 24 hours (the semester-8+ limit).
// A Winter-only failed course (no dependents) is left for the exit-exam demos.
const GRADUATING_PASSED_ELECTIVES = ['CSEN 907', 'CSEN 1006', 'CSEN 1016'];
const GRADUATING_YEAR_START = 2026;

const seasonForSemester = (semester) => (semester % 2 === 1 ? 'Winter' : 'Spring');

// Builds passed records for every CS study-plan course through `throughSemester` (and the chosen
// electives), with optional failed, unattended or current courses for the demos.
// currentSemester dates the history so the latest semester is the year before 2026/2027.
export const graduatingAcademicRecords = (studentId, {
  failedCourseCode = null, throughSemester = 9, passedElectives = GRADUATING_PASSED_ELECTIVES,
  currentSemester = 11, unattendedCodes = [],
} = {}) => {
  const yearForSemester = (semester) => {
    const start = GRADUATING_YEAR_START - Math.ceil((currentSemester - semester) / 2);
    return `${start}/${start + 1}`;
  };
  const records = [];
  for (const course of courses) {
    const plan = course.studyPlan.find(({ major }) => major === 'CS');
    if (!plan) continue;
    if (!passedElectives.includes(course.code) && plan.semester > throughSemester) continue;
    const at = { studentId, courseCode: course.code, academicYear: yearForSemester(plan.semester), season: seasonForSemester(plan.semester) };
    if (course.code === failedCourseCode) records.push({ ...at, result: 'failed', grade: '5.0' });
    else if (unattendedCodes.includes(course.code)) records.push({ ...at, result: 'unattended' });
    else records.push({ ...at, result: 'passed', grade: '2.3' });
  }
  return records;
};

// Semester-11 students a year behind, with one Spring and one Winter left: passed electives bring each
// term to the limit
const YEAR_BEHIND = { throughSemester: 8 };

// Nour Adel (DMET, semester 5 in 2026/2027): semesters 1-4 passed, except her failed courses and the
// courses her extra-hours requests and payments are about, so her transcript is not empty.
const NOUR_ID = '64-11872';
const NOUR_SKIPPED = new Set([
  'MATH 301', 'CSEN 301', 'CSEN 401',
  'CSEN 403', 'MATH 401', 'ELCT 401', 'CSEN 503', 'CSEN 602', 'DMET 501', 'DMET 502', 'DMET 601', 'DMET 603', 'MNGT 601',
]);
const NOUR_GRADES = ['1.7', '2.0', '2.3', '2.7', '3.0'];
const nourYear = (semester) => {
  const start = 2024 + Math.floor((semester - 1) / 2);
  return `${start}/${start + 1}`;
};
const nourPassedRecords = () => courses.flatMap((course, index) => {
  const plan = course.studyPlan.find(({ major }) => major === 'DMET');
  if (!plan || plan.semester > 4 || NOUR_SKIPPED.has(course.code)) return [];
  return [{
    studentId: NOUR_ID, courseCode: course.code, academicYear: nourYear(plan.semester),
    season: plan.semester % 2 === 1 ? 'Winter' : 'Spring', result: 'passed', grade: NOUR_GRADES[index % NOUR_GRADES.length],
  }];
});

export const academicRecords = [
  // Nour: failed in semesters 3-4 (CSEN 401 is repeated, so its extra hours cost EGP 1,000/hour)
  ...nourPassedRecords(),
  { studentId: NOUR_ID, courseCode: 'MATH 301', academicYear: '2025/2026', season: 'Winter', result: 'failed', grade: '5.0' },
  { studentId: NOUR_ID, courseCode: 'CSEN 301', academicYear: '2025/2026', season: 'Winter', result: 'failed', grade: '5.0' },
  { studentId: NOUR_ID, courseCode: 'CSEN 401', academicYear: '2025/2026', season: 'Spring', result: 'failed', grade: '5.0' },

  // Youssef: a retaken course passed later, plus one still failed
  { studentId: '61-10561', courseCode: 'CSEN 301', academicYear: '2023/2024', season: 'Winter', result: 'failed', grade: '5.0' },
  { studentId: '61-10561', courseCode: 'CSEN 301', academicYear: '2024/2025', season: 'Winter', result: 'passed', grade: '2.3' },
  { studentId: '61-10561', courseCode: 'CSEN 401', academicYear: '2024/2025', season: 'Spring', result: 'failed', grade: '5.0' },

  // Req 108 exit exams (all Sherif Galal's students):
  // Hussein: one failed course not offered in the next terms; his request was rejected, so a new one can be sent
  { studentId: '61-18102', courseCode: 'MATH 301', academicYear: '2024/2025', season: 'Winter', result: 'failed', grade: '5.0' },
  // Yara: the same, with a request already pending (seed/data/exit-exam-requests.js)
  { studentId: '58-10321', courseCode: 'CSEN 301', academicYear: '2024/2025', season: 'Winter', result: 'failed', grade: '5.0' },
  // Nada: the same, with an approved request
  { studentId: '58-10765', courseCode: 'CSEN 301', academicYear: '2024/2025', season: 'Winter', result: 'failed', grade: '5.0' },
  // Tamer: two failed courses, so no exit exam
  { studentId: '58-10654', courseCode: 'MATH 301', academicYear: '2024/2025', season: 'Winter', result: 'failed', grade: '5.0' },
  { studentId: '58-10654', courseCode: 'CSEN 301', academicYear: '2023/2024', season: 'Winter', result: 'failed', grade: '5.0' },

  // Karim: unattended courses
  { studentId: '61-13390', courseCode: 'MATH 301', academicYear: '2023/2024', season: 'Winter', result: 'unattended' },
  { studentId: '61-13390', courseCode: 'CSEN 301', academicYear: '2024/2025', season: 'Winter', result: 'unattended' },

  // Mariam: one failed and one unattended course
  { studentId: '67-15563', courseCode: 'MATH 301', academicYear: '2024/2025', season: 'Winter', result: 'failed', grade: '5.0' },
  { studentId: '67-15563', courseCode: 'CSEN 202', academicYear: '2024/2025', season: 'Spring', result: 'unattended' },

  // Farida: unattended course
  { studentId: '61-17834', courseCode: 'CSEN 501', academicYear: '2024/2025', season: 'Winter', result: 'unattended' },

  // Abdelrahman: two failed courses
  { studentId: '58-18101', courseCode: 'CSEN 301', academicYear: '2023/2024', season: 'Winter', result: 'failed', grade: '5.0' },
  { studentId: '58-18101', courseCode: 'CSEN 401', academicYear: '2024/2025', season: 'Spring', result: 'failed', grade: '5.0' },

  // Omar: passed history and one current course, so no candidates
  { studentId: '64-10234', courseCode: 'CSEN 301', academicYear: '2023/2024', season: 'Winter', result: 'passed', grade: '1.7' },
  { studentId: '64-10234', courseCode: 'CSEN 401', academicYear: '2024/2025', season: 'Spring', result: 'passed', grade: '2.3' },
  { studentId: '64-10234', courseCode: 'CSEN 501', academicYear: '2026/2027', season: 'Winter', result: 'current' },

  // Ahmed Makhlouf (Submitted plan, limit 24): Spring is unattended CSEN 401 + 20 hours of semester 10,
  // Winter 24 hours of semester 9, so the Coordinator can accept it
  ...graduatingAcademicRecords('58-18103', {
    ...YEAR_BEHIND, unattendedCodes: ['CSEN 401'],
    passedElectives: ['CSEN 905', 'CSEN 906', 'CSEN 907', 'CSEN 1004', 'CSEN 1006', 'CSEN 1016'],
  }),

  // Hassan Tarek (Accepted plan, probation limit 18): 16 hours left in each of Spring and Winter
  ...graduatingAcademicRecords('58-10987', {
    ...YEAR_BEHIND,
    passedElectives: ['CSEN 905', 'CSEN 906', 'CSEN 909', 'CSEN 910', 'CSEN 907', 'CSEN 1004', 'CSEN 1005', 'CSEN 1006', 'CSEN 1016'],
  }),

  // Rania's semester-11 showcase students (generated; see graduatingAcademicRecords)
  ...graduatingAcademicRecords('58-18201', { failedCourseCode: 'CSEN 605' }),
  ...graduatingAcademicRecords('58-18202', { failedCourseCode: 'CSEN 605' }),
  ...graduatingAcademicRecords('58-18203', { failedCourseCode: 'CSEN 703' }),
  ...graduatingAcademicRecords('58-18204'),
];
