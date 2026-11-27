// Seed academic records. Course codes are resolved to ids in seed.js.
import { advisingStudents } from './users.js';
import { advisingSchedules } from './schedules.js';
import { reviewSchedules } from './slot-change-requests.js';
import { courses } from './courses.js';

// Req 103-115: Rania's semester-11 students. Semesters 1-9 of the CS plan plus three Spring
// electives are passed, so the remaining Spring load is exactly 24 hours (the semester-8+ limit).
// A Winter-only failed course (no dependents) is left for the exit-exam demos.
const GRADUATING_PASSED_ELECTIVES = ['CSEN 907', 'CSEN 1006', 'CSEN 1016'];
const GRADUATING_YEAR_START = new Date().getFullYear();
const academicYearAgo = (years) => {
  const start = GRADUATING_YEAR_START - years;
  return `${start}/${start + 1}`;
};

const seasonForSemester = (semester) => (semester % 2 === 1 ? 'Winter' : 'Spring');

// Builds passed records for every CS study-plan course through `throughSemester` (and the chosen
// electives), with optional failed, unattended or current courses for the demos.
// currentSemester dates the history so the latest semester is the year before 2026/2027.
export const graduatingAcademicRecords = (studentId, {
  failedCourseCode = null, failedCodes = [], throughSemester = 9,
  passedElectives = GRADUATING_PASSED_ELECTIVES, currentSemester = 11, unattendedCodes = [],
} = {}) => {
  const failed = new Set([...(failedCourseCode ? [failedCourseCode] : []), ...failedCodes]);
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
    if (failed.has(course.code)) records.push({ ...at, result: 'failed', grade: '5.0' });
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
  'MATH 301', 'MATH 401', 'DE 303', 'PHYSp 301', 'CSEN 301', 'CSEN 401',
  'CPS 402', 'AS 102', 'CHEMp 102', 'CHEMt 102', 'CSEN 403', 'CSIS 402', 'ELCT 401',
]);
const NOUR_GRADES = ['1.7', '2.0', '2.3', '2.7', '3.0'];
const nourYear = (semester) => {
  const start = GRADUATING_YEAR_START - 2 + Math.floor((semester - 1) / 2);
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

const recordedAttempts = [
  // Nour: failed in semester 3 (PHYSp 301 is repeated, so its extra hours cost EGP 1,000/hour).
  // MATH 301 Makeup 1 failed backs the Rejected "First-makeup eligibility" removal (already used).
  ...nourPassedRecords(),
  { studentId: NOUR_ID, courseCode: 'MATH 301', academicYear: academicYearAgo(1), season: 'Winter', result: 'failed', grade: '5.0' },
  { studentId: NOUR_ID, courseCode: 'MATH 301', academicYear: academicYearAgo(1), season: 'Makeup 1', result: 'failed', grade: '5.0' },
  { studentId: NOUR_ID, courseCode: 'DE 303', academicYear: academicYearAgo(1), season: 'Winter', result: 'unattended' },
  { studentId: NOUR_ID, courseCode: 'PHYSp 301', academicYear: academicYearAgo(1), season: 'Winter', result: 'failed', grade: '5.0' },

  // Salma passed Chemistry on the Summer repeat.
  { studentId: '67-12045', courseCode: 'CHEMt 102', academicYear: academicYearAgo(1), season: 'Winter', result: 'failed', grade: '5.0' },
  { studentId: '67-12045', courseCode: 'CHEMt 102', academicYear: academicYearAgo(1), season: 'Summer', result: 'passed', grade: '2.3' },

  // Youssef passed the second makeup after failing the first, and still has one other failed course.
  { studentId: '61-10561', courseCode: 'CSEN 301', academicYear: academicYearAgo(2), season: 'Winter', result: 'failed', grade: '5.0' },
  { studentId: '61-10561', courseCode: 'CSEN 301', academicYear: academicYearAgo(2), season: 'Makeup 1', result: 'failed', grade: '5.0' },
  { studentId: '61-10561', courseCode: 'CSEN 301', academicYear: academicYearAgo(2), season: 'Makeup 2', result: 'passed', grade: '2.3' },
  { studentId: '61-10561', courseCode: 'CSEN 401', academicYear: academicYearAgo(1), season: 'Spring', result: 'failed', grade: '5.0' },

  // Req 108 exit exams (Sherif Galal). Use Winter-only failed courses that the Spring lifecycle
  // seed never offers, so Approve / a new request still pass loadEligibility.
  // Hussein: one failed course; request was rejected, so a new one can be sent
  { studentId: '61-18102', courseCode: 'CSEN 503', academicYear: academicYearAgo(2), season: 'Winter', result: 'failed', grade: '5.0' },
  // Yara (Pending) and Nada (Approved): full CS history through semester 8, one Winter failed course
  ...graduatingAcademicRecords('58-10321', {
    failedCourseCode: 'CSEN 605', throughSemester: 8, currentSemester: 9, passedElectives: [],
  }),
  ...graduatingAcademicRecords('58-10765', {
    failedCourseCode: 'CSEN 605', throughSemester: 8, currentSemester: 9, passedElectives: [],
  }),
  // Tamer: two failed courses, so no exit exam; full history so his Draft graduation plan is realistic
  ...graduatingAcademicRecords('58-10654', {
    failedCodes: ['CSEN 605', 'CSEN 503'], throughSemester: 8, currentSemester: 9, passedElectives: [],
  }),

  // Karim: unattended courses
  { studentId: '61-13390', courseCode: 'MATH 301', academicYear: academicYearAgo(3), season: 'Winter', result: 'unattended' },
  { studentId: '61-13390', courseCode: 'DE 303', academicYear: academicYearAgo(2), season: 'Winter', result: 'unattended' },

  // Mariam: one failed and one unattended course
  { studentId: '67-15563', courseCode: 'MATH 301', academicYear: academicYearAgo(2), season: 'Winter', result: 'failed', grade: '5.0' },
  { studentId: '67-15563', courseCode: 'CSEN 202', academicYear: academicYearAgo(2), season: 'Spring', result: 'unattended' },

  // Farida: unattended course
  { studentId: '61-17834', courseCode: 'CSEN 501', academicYear: academicYearAgo(2), season: 'Winter', result: 'unattended' },

  // Abdelrahman: semesters 1-6 of CS with CSEN 605 and CSEN 401 still failed (returned graduation draft)
  ...graduatingAcademicRecords('58-18101', {
    failedCodes: ['CSEN 605', 'CSEN 401'], throughSemester: 6, currentSemester: 7, passedElectives: [],
  }).filter((row) => !['CSEN 403', 'MNGT 601'].includes(row.courseCode)),

  // Laila: CSEN 401 failed so her paid extra-hours settlement is priced as repeated (EGP 1,000/h)
  { studentId: '64-14421', courseCode: 'CSEN 401', academicYear: academicYearAgo(2), season: 'Spring', result: 'failed', grade: '5.0' },
  ...graduatingAcademicRecords('64-14421', {
    throughSemester: 5, currentSemester: 6, passedElectives: [],
  }).filter((record) => record.courseCode !== 'CSEN 401'),

  // Omar: passed history and one current course, so no candidates
  { studentId: '64-10234', courseCode: 'CSEN 301', academicYear: academicYearAgo(3), season: 'Winter', result: 'passed', grade: '1.7' },
  { studentId: '64-10234', courseCode: 'CSEN 401', academicYear: academicYearAgo(2), season: 'Spring', result: 'passed', grade: '2.3' },
  { studentId: '64-10234', courseCode: 'CSEN 501', academicYear: academicYearAgo(0), season: 'Winter', result: 'current' },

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

  // Exactly 157 passed hours. The failed prerequisites also keep their two dependent courses out.
  ...graduatingAcademicRecords('61-19101', {
    throughSemester: 6, currentSemester: 7, passedElectives: [], failedCodes: ['CSEN 501', 'CSEN 503', 'MATH 501'],
  }).filter((row) => !['DMET 602', 'CSEN 604', 'MNGT 601', 'CSEN 602', 'DMET 601'].includes(row.courseCode)),
  // The bachelor exception allows two failed non-English courses with all other evidence present.
  ...graduatingAcademicRecords('61-19102', {
    throughSemester: 6, currentSemester: 7, passedElectives: [], failedCodes: ['MATH 501', 'CSEN 605'],
  }),

  // Rania's semester-11 showcase students (generated; see graduatingAcademicRecords)
  ...graduatingAcademicRecords('58-18201', { failedCourseCode: 'CSEN 605' }),
  ...graduatingAcademicRecords('58-18202', { failedCourseCode: 'CSEN 605' }),
  ...graduatingAcademicRecords('58-18203', { failedCourseCode: 'CSEN 703' }).filter((row) => row.courseCode !== 'CHEMt 102'),
  ...graduatingAcademicRecords('58-18204'),
];

// Complete the shorter transcript examples from earlier semesters. Preserve explicitly recorded
// attempts and leave the courses on this Winter's schedule in progress.
const partialHistories = new Set([
  '64-10234', '61-10561', '67-12045', '61-13390', '67-15563', '64-16702', '61-17834', '61-18102', '64-18104',
]);
const winterSchedules = [...advisingSchedules, ...reviewSchedules];
export const academicRecords = advisingStudents.flatMap((student) => {
  const { studentId, currentSemester, major } = student;
  const groups = winterSchedules.find((row) => row.studentId === studentId)?.groups ?? [];
  const currentCodes = new Set(groups.map((group) => group.replace(/ (Lecture|Tutorial|Lab) \d+$/, '')));
  const records = recordedAttempts.filter((row) => row.studentId === studentId &&
    !(currentCodes.has(row.courseCode) && ['passed', 'current'].includes(row.result)));
  const recordedCodes = new Set(records.map((row) => row.courseCode));
  if (partialHistories.has(studentId)) {
    for (const course of courses) {
      // Undeclared students share the common foundation courses.
      const plan = major ? course.studyPlan.find((row) => row.major === major)
        : course.studyPlan.length === 2 && course.studyPlan[0];
      if (!plan || plan.semester >= currentSemester || currentCodes.has(course.code) || recordedCodes.has(course.code)) continue;
      if (studentId === '61-13390' && course.code === 'CSEN 401') continue; // Approved Spring request
      const year = GRADUATING_YEAR_START - Math.ceil((currentSemester - plan.semester) / 2);
      records.push({ studentId, courseCode: course.code, academicYear: `${year}/${year + 1}`,
        season: seasonForSemester(plan.semester), result: 'passed', grade: '2.3' });
    }
  }
  for (const courseCode of currentCodes) {
    records.push({ studentId, courseCode, academicYear: academicYearAgo(0), season: 'Winter', result: 'current' });
  }
  // Req 59: a historical three-failure season explains advising even after the student has caught up.
  if (student.advisingReasons.includes('failedCourses') && studentId !== '61-19101') {
    return records.flatMap((row) => {
      if (row.result !== 'passed' || ![studentId === NOUR_ID ? 'PHYS 101' : 'CHEMp 102', 'DE 101', 'EDPT 201'].includes(row.courseCode)) return [row];
      return [{ ...row, result: 'failed', grade: '5.0' }, { ...row, season: 'Makeup 1' }];
    });
  }
  return records;
});

const creditHoursByCode = new Map(courses.map((course) => [course.code, course.creditHours]));
export const completedHoursFor = (studentId) => {
  const passed = new Set(academicRecords.filter((row) => row.studentId === studentId && row.result === 'passed')
    .map((row) => row.courseCode));
  return [...passed].reduce((hours, code) => hours + creditHoursByCode.get(code), 0);
};
