// Req 73-74: isolated test data for existing-draft consumers, not a Group 3 runtime workflow.
export const advisingDraftQaTerm = {
  season: 'Winter',
  academicYear: '2030/2031',
  termStart: new Date('2030-09-01T00:00:00Z'),
  termEnd: new Date('2031-01-31T00:00:00Z'),
  teachingStart: new Date('2030-09-15T00:00:00Z'),
  teachingEnd: new Date('2031-01-15T00:00:00Z'),
  advisingDeadline: new Date('2030-09-30T00:00:00Z'),
  swapDeadline: new Date('2030-10-15T00:00:00Z'),
};

export const advisingDraftQaInstructor = {
  fullName: 'QA Advising Draft Instructor',
  email: 'qa.advising-draft@guc.edu.eg',
};

export const advisingDraftQaPeriods = [
  ['08:15', '09:45'], ['10:00', '11:30'], ['11:45', '13:15'],
  ['13:45', '15:15'], ['15:45', '17:15'],
];

export const advisingDraftQaStudents = [
  {
    studentId: '99-73001', fullName: 'QA Draft Standard', email: 'qa.draft.standard@student.guc.edu.eg',
    currentSemester: 5, gpa: 2, completedThrough: 4, selected: ['MATH 501'],
  },
  {
    studentId: '99-73002', fullName: 'QA Draft Probation', email: 'qa.draft.probation@student.guc.edu.eg',
    currentSemester: 5, gpa: 3.85, completedThrough: 4,
    selected: ['MATH 501', 'CSEN 501', 'CSEN 503', 'CSEN 605'],
  },
  {
    studentId: '99-73003', fullName: 'QA Draft Existing Overbudget', email: 'qa.draft.overbudget@student.guc.edu.eg',
    currentSemester: 9, gpa: 2, completedThrough: 6,
    // Computer Vision also needs this semester-7 prerequisite, not copied student history.
    additionalPassed: ['DMET 502'],
    selected: ['DMET 901', 'CSEN 901', 'CSEN 903', 'CSEN 905', 'CSEN 909', 'CSEN 910', 'CSEN 911'],
  },
  {
    studentId: '99-73004', fullName: 'QA Draft Bachelor Companions', email: 'qa.draft.bachelor@student.guc.edu.eg',
    currentSemester: 9, gpa: 2, completedThrough: 6, failed: ['DE 101', 'DE 303'],
    selected: ['CSEN 901', 'DE 101', 'DE 303'], bachelorProject: true,
  },
  {
    studentId: '99-73005', fullName: 'QA Draft Missing GPA', email: 'qa.draft.missing-gpa@student.guc.edu.eg',
    currentSemester: 5, gpa: null, completedThrough: 4, selected: ['MATH 501'],
  },
];
