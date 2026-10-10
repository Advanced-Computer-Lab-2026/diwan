// Seed data for the schedule views (reqs 31-33, 49): the CS semester 5 offerings in the Winter term,
// a published template for study group 1 and a few student schedules in every status.

// GUC periods, as on the weekly grid
const PERIODS = { 1: ['08:15', '09:45'], 2: ['10:00', '11:30'], 3: ['11:45', '13:15'], 4: ['13:45', '15:15'], 5: ['15:45', '17:15'] };
const at = (day, period, room) => ({ day, startTime: PERIODS[period][0], endTime: PERIODS[period][1], room });

// Every tutorial and lab belongs to lecture group 1, so study group N = Lecture 1 + Tutorial N (+ Lab N)
const lecture = (sessions) => ({ type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions });
const tutorial = (groupNumber, sessions) => ({ type: 'Tutorial', groupNumber, lectureGroup: 1, maxCapacity: 25, sessions });
const lab = (groupNumber, sessions) => ({ type: 'Lab', groupNumber, lectureGroup: 1, maxCapacity: 20, sessions });

// Only used when seed.js has not already created a Winter term
export const term = {
  season: 'Winter',
  academicYear: '2026/2027',
  termStart: new Date('2026-09-26'),
  termEnd: new Date('2027-01-30'),
  teachingStart: new Date('2026-09-26'),
  teachingEnd: new Date('2027-01-07'),
  advisingDeadline: new Date('2026-10-15'),
  swapDeadline: new Date('2026-10-20'),
};

export const instructors = [
  { fullName: 'Amr Fathy', email: 'amr.fathy@guc.edu.eg' },
  { fullName: 'Nadia Samir', email: 'nadia.samir@guc.edu.eg' },
  { fullName: 'Hesham Kamel', email: 'hesham.kamel@guc.edu.eg' },
  { fullName: 'Rana Adly', email: 'rana.adly@guc.edu.eg' },
];

// Sessions follow the curriculum sheet: 2 hours = 1 session (CSEN 502 has 4 lecture hours, so 2 lectures)
export const offerings = [
  {
    code: 'MATH 501',
    instructors: ['nadia.samir@guc.edu.eg'],
    slots: [
      lecture([at('Saturday', 1, 'H13')]),
      tutorial(1, [at('Saturday', 3, 'C6.201')]),
      tutorial(2, [at('Saturday', 4, 'C6.207')]),
    ],
  },
  {
    code: 'DMET 501',
    instructors: ['rana.adly@guc.edu.eg'],
    slots: [
      lecture([at('Saturday', 2, 'H13')]),
      tutorial(1, [at('Saturday', 4, 'C6.202')]),
      tutorial(2, [at('Saturday', 3, 'C6.208')]),
    ],
  },
  {
    code: 'CSEN 501',
    instructors: ['amr.fathy@guc.edu.eg'],
    slots: [
      lecture([at('Sunday', 1, 'H14')]),
      tutorial(1, [at('Sunday', 3, 'C6.203')]),
      tutorial(2, [at('Sunday', 4, 'C6.209')]),
      lab(1, [at('Sunday', 4, 'C7.301')]),
      lab(2, [at('Sunday', 3, 'C7.302')]),
    ],
  },
  {
    code: 'CSEN 503',
    instructors: ['hesham.kamel@guc.edu.eg'],
    slots: [
      lecture([at('Sunday', 2, 'H14')]),
      tutorial(1, [at('Monday', 3, 'C6.204')]),
      tutorial(2, [at('Monday', 4, 'C6.210')]),
    ],
  },
  {
    code: 'CSEN 605',
    instructors: ['hesham.kamel@guc.edu.eg'],
    slots: [
      lecture([at('Monday', 1, 'H13')]),
      tutorial(1, [at('Monday', 4, 'C6.205')]),
      tutorial(2, [at('Monday', 3, 'C6.211')]),
    ],
  },
  {
    code: 'CSEN 502',
    instructors: ['amr.fathy@guc.edu.eg', 'nadia.samir@guc.edu.eg'],
    slots: [
      lecture([at('Monday', 2, 'H13'), at('Wednesday', 1, 'H13')]),
      tutorial(1, [at('Wednesday', 2, 'C6.206')]),
      tutorial(2, [at('Tuesday', 2, 'C6.212')]),
    ],
  },
].map((offering) => ({ ...offering, eligibleGroups: [{ major: 'CS', semester: 5 }] }));

// Study group 2 is left without a template, so the Coordinator can still create one (req 28)
export const templates = [
  { major: 'CS', semester: 5, studyGroup: 1, students: ['64-10458', '64-10972'] },
];

// Advising schedules are built group by group ("<course code> <type> <group number>")
export const advisingSchedules = [
  {
    // Omar Hassan: complete and waiting for his review, so he can see it
    studentId: '64-10234',
    status: 'Ready for Student Review',
    groups: ['MATH 501 Lecture 1', 'MATH 501 Tutorial 2', 'CSEN 501 Lecture 1', 'CSEN 501 Tutorial 1', 'CSEN 501 Lab 1', 'CSEN 503 Lecture 1', 'CSEN 503 Tutorial 2'],
  },
  {
    // Laila Ibrahim: final, so she can also download and print it
    studentId: '64-14421',
    status: 'Processed',
    groups: ['DMET 501 Lecture 1', 'DMET 501 Tutorial 1', 'CSEN 605 Lecture 1', 'CSEN 605 Tutorial 2', 'CSEN 502 Lecture 1', 'CSEN 502 Tutorial 1'],
  },
  {
    // Hassan Tarek: an incomplete draft, hidden from him but visible to staff
    studentId: '58-10987',
    status: 'Draft',
    groups: ['CSEN 503 Lecture 1'],
  },
];
