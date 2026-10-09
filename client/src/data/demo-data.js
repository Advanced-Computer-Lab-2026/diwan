import { getGradeDetails } from '../config/grading.js';

export const DEMO_PASSWORD = 'Diwan2026!';

export const DEMO_DATA_NOTICE =
  'Fictional, illustrative demo records, not complete university records. Credit hours, GPA, standing, and workflow fields are mock values, not official calculations. Curriculum course names and codes are used only where unambiguous.';

function freezeFixture(value) {
  Object.values(value).forEach((entry) => {
    if (entry && typeof entry === 'object') freezeFixture(entry);
  });
  return Object.freeze(value);
}

const salma = {
  id: 'advisor-salma',
  fullName: 'Salma Farouk',
  email: 'salma.farouk@guc.edu.eg',
};

const youssef = {
  id: 'advisor-youssef',
  fullName: 'Youssef Adel',
  email: 'youssef.adel@guc.edu.eg',
};

export const advisingStudents = freezeFixture([
  {
    id: '64-12345',
    studentId: '64-12345',
    fullName: 'Nour Hassan',
    email: 'nour.hassan@student.guc.edu.eg',
    studentType: 'Advising',
    role: 'advising-student',
    major: 'CS',
    currentSemester: 6,
    academicStanding: getGradeDetails('B-').standing,
    academicStatus: 'Good Standing',
    advisor: salma,
    scheduleStatus: 'Ready for Student Review',
    gpa: 2.3,
    completedHours: 15,
    blockingStep: 'Student review',
    lastUpdated: '2026-10-01T09:30:00.000Z',
    advisingReason: 'Unattended courses',
    pendingRequestType: 'None',
  },
  {
    id: '65-23456',
    studentId: '65-23456',
    fullName: 'Maya Ahmed',
    email: 'maya.ahmed@student.guc.edu.eg',
    studentType: 'Advising',
    role: 'advising-student',
    major: 'DMET',
    currentSemester: 5,
    academicStanding: getGradeDetails('D').standing,
    academicStatus: 'Probation',
    advisor: salma,
    scheduleStatus: 'Draft',
    gpa: 3.85,
    completedHours: 12,
    blockingStep: 'Advisor course selection',
    lastUpdated: '2026-09-30T12:15:00.000Z',
    advisingReason: 'Probation',
    pendingRequestType: 'None',
  },
  {
    id: '63-34567',
    studentId: '63-34567',
    fullName: 'Ziad Ali',
    email: 'ziad.ali@student.guc.edu.eg',
    studentType: 'Advising',
    role: 'advising-student',
    major: 'CS',
    currentSemester: 7,
    academicStanding: getGradeDetails('C+').standing,
    academicStatus: 'Good Standing',
    advisor: youssef,
    scheduleStatus: 'Pending Approval',
    gpa: 2.8,
    completedHours: 9,
    blockingStep: 'Coordinator approval',
    lastUpdated: '2026-10-01T11:00:00.000Z',
    advisingReason: 'Transfer from another university',
    pendingRequestType: 'Extra hours',
  },
  {
    id: '62-45678',
    studentId: '62-45678',
    fullName: 'Lina Mostafa',
    email: 'lina.mostafa@student.guc.edu.eg',
    studentType: 'Advising',
    role: 'advising-student',
    major: 'DMET',
    currentSemester: 8,
    academicStanding: getGradeDetails('A').standing,
    academicStatus: 'Good Standing',
    advisor: youssef,
    scheduleStatus: 'Processed',
    gpa: 1.2,
    completedHours: 15,
    blockingStep: 'None',
    lastUpdated: '2026-09-29T08:45:00.000Z',
    advisingReason: 'Unattended courses',
    pendingRequestType: 'None',
  },
]);

const nour = advisingStudents[0];

export const demoAccounts = freezeFixture([
  {
    id: nour.id,
    fullName: nour.fullName,
    email: nour.email,
    role: nour.role,
    studentId: nour.studentId,
    studentType: nour.studentType,
    currentSemester: nour.currentSemester,
    major: nour.major,
    academicStanding: nour.academicStanding,
    academicStatus: nour.academicStatus,
    gpa: nour.gpa,
    advisor: nour.advisor,
    scheduleStatus: nour.scheduleStatus,
  },
  {
    id: '66-56789',
    fullName: 'Adam Ahmed',
    email: 'adam.ahmed@student.guc.edu.eg',
    role: 'normal-student',
    studentId: '66-56789',
    studentType: 'Normal',
    currentSemester: 3,
    major: 'CS',
    academicStanding: getGradeDetails('B+').standing,
    academicStatus: 'Good Standing',
    gpa: 1.7,
    advisor: null,
    scheduleStatus: 'Schedule Assigned',
  },
  { ...salma, role: 'advisor' },
  {
    id: 'coordinator-omar',
    fullName: 'Omar Khaled',
    email: 'omar.khaled@guc.edu.eg',
    role: 'coordinator',
  },
  {
    id: 'administrator-dina',
    fullName: 'Dina Mansour',
    email: 'dina.mansour@guc.edu.eg',
    role: 'administrator',
  },
]);

// This account is deliberately excluded from public demo choices and session restore.
export const inactiveDemoAccount = freezeFixture({
  id: 'inactive-demo',
  fullName: 'Inactive Account',
  email: 'inactive.demo@student.guc.edu.eg',
  role: 'advising-student',
  active: false,
});

// Credit hours and seasons are illustrative, not inferred from curriculum contact hours.
const courseCatalogue = {
  'CSEN 102': ['Introduction to Computer Science', [], 'Winter'],
  'ELCT 201': ['Digital Logic Design', [], 'Spring'],
  'CSEN 202': ['Introduction to Computer Programming', ['CSEN 102'], 'Spring'],
  'CSEN 301': ['Data Structures and Algorithms', ['CSEN 102', 'CSEN 202'], 'Winter'],
  'CSEN 403': ['Concepts of Programming Languages', ['CSEN 202'], 'Spring'],
  'CSEN 401': ['Computer Programming Lab', ['CSEN 202', 'CSEN 301'], 'Spring'],
  'CSEN 501': ['Data Base I', [], 'Winter'],
  'CSEN 503': ['Introduction to Communication Networks', ['CSEN 301'], 'Winter'],
  'CSEN 602': ['Operating Systems', ['CSEN 301'], 'Spring'],
  'CSEN 603': ['Software Engineering', [], 'Spring'],
  'CSEN 604': ['Data Bases II', ['CSEN 501'], 'Spring'],
  'DMET 501': ['Introduction to Media Engineering', ['CSEN 202'], 'Winter'],
  'DMET 601': ['Web Technologies and Usability', ['CSEN 202'], 'Spring'],
  'DMET 602': ['Network and Media lab', ['CSEN 503'], 'Spring'],
};

function course(code) {
  const [name, prerequisites, offeringSeason] = courseCatalogue[code];
  return {
    id: code.toLowerCase().replace(' ', '-'),
    code,
    name,
    creditHours: 3,
    prerequisites: [...prerequisites],
    offeringSeason,
  };
}

const transcriptSamples = {
  '64-12345': {
    '2025-2026': [
      ['Winter', [['CSEN 301', 'F', 'Failed']]],
      ['Spring', [['CSEN 403', 'B']]],
      ['First Makeup', [['CSEN 301', 'F', 'Failed']]],
      ['Second Makeup', [['CSEN 301', 'C']]],
    ],
    '2024-2025': [
      ['Winter', [['CSEN 102', 'A']]],
      ['Spring', [['ELCT 201', 'B+'], ['CSEN 202', 'B']]],
    ],
  },
  '65-23456': {
    '2025-2026': [
      ['Winter', [['CSEN 301', 'F', 'Failed']]],
      ['First Makeup', [['CSEN 301', 'D']]],
    ],
    '2024-2025': [
      ['Winter', [['CSEN 102', 'C']]],
      ['Spring', [['ELCT 201', 'D'], ['CSEN 202', 'D']]],
    ],
  },
  '63-34567': {
    '2025-2026': [
      ['Winter', [['CSEN 301', 'F', 'Failed']]],
      ['Spring', [['CSEN 403', 'F', 'Failed']]],
    ],
    '2024-2025': [
      ['Winter', [['CSEN 102', 'B']]],
      ['Spring', [['ELCT 201', 'C'], ['CSEN 202', 'C']]],
    ],
  },
  '62-45678': {
    '2025-2026': [
      ['Winter', [['CSEN 301', 'A']]],
      ['Summer', [['DMET 501', 'A-']]],
    ],
    '2024-2025': [
      ['Winter', [['CSEN 102', 'A']]],
      ['Spring', [['ELCT 201', 'B'], ['CSEN 202', 'A-']]],
    ],
  },
};

export const transcripts = freezeFixture(
  Object.fromEntries(advisingStudents.map((student) => [
    student.studentId,
    Object.fromEntries(Object.entries(transcriptSamples[student.studentId]).map(
      ([academicYear, samples]) => [academicYear, {
        student,
        academicYear,
        terms: samples.map(([name, results]) => ({
          name,
          courses: results.map(([code, grade, result = 'Passed']) => {
            const record = course(code);
            return {
              id: `${student.studentId}-${academicYear}-${name.toLowerCase().replaceAll(' ', '-')}-${record.id}`,
              code,
              name: record.name,
              creditHours: record.creditHours,
              grade,
              result,
            };
          }),
        })),
      }],
    )),
  ])),
);

const coursePlans = {
  '64-12345': {
    current: ['CSEN 401', 'CSEN 501'],
    remaining: ['CSEN 503', 'CSEN 602', 'CSEN 603', 'CSEN 604'],
  },
  '65-23456': {
    current: ['DMET 501', 'CSEN 503'],
    remaining: ['DMET 601', 'DMET 602'],
  },
  '63-34567': {
    current: ['CSEN 301', 'CSEN 403'],
    remaining: ['CSEN 401', 'CSEN 501', 'CSEN 503', 'CSEN 602', 'CSEN 603', 'CSEN 604'],
  },
  '62-45678': {
    current: ['CSEN 503', 'DMET 601'],
    remaining: ['DMET 602'],
  },
};

export const academicHistories = freezeFixture(
  Object.fromEntries(advisingStudents.map((student) => {
    const years = Object.keys(transcripts[student.studentId]).sort().reverse();
    const passedCourses = new Map();
    // Keep one passed result per course; failed makeup attempts remain transcript-only.
    [...years].reverse().forEach((year) => {
      transcripts[student.studentId][year].terms.forEach((term) => {
        term.courses.filter((record) => record.result === 'Passed').forEach((record) => {
          passedCourses.set(record.code, {
            ...course(record.code),
            grade: record.grade,
            result: record.result,
          });
        });
      });
    });
    const plan = coursePlans[student.studentId];
    return [student.studentId, {
      student,
      completedCourses: [...passedCourses.values()],
      currentCourses: plan.current.map(course),
      remainingCourses: plan.remaining.map(course),
      academicYears: years,
    }];
  })),
);
