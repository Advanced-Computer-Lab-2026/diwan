// Seed data for the schedule views (reqs 31-33, 49): the CS semester 5 offerings in the Winter term,
// published templates for Group 1 · Tutorial 1 and Group 2 · Tutorial 22, and student schedules in every status.

// GUC periods, as on the weekly grid
const PERIODS = { 1: ['08:15', '09:45'], 2: ['10:00', '11:30'], 3: ['11:45', '13:15'], 4: ['13:45', '15:15'], 5: ['15:45', '17:15'] };
const at = (day, period, room) => ({ day, startTime: PERIODS[period][0], endTime: PERIODS[period][1], room });

// GUC groups: Group 1 = Lecture 1 with Tutorials 1 and 2; Group 2 = Lecture 2 with Tutorial 22.
// Lab N goes with Tutorial N. A student's group is Lecture L + Tutorial T (+ Lab T)
const lecture = (sessions, groupNumber = 1) => ({ type: 'Lecture', groupNumber, maxCapacity: 120, sessions });
const tutorial = (groupNumber, sessions, lectureGroup = 1) => ({ type: 'Tutorial', groupNumber, lectureGroup, maxCapacity: 25, sessions });
const lab = (groupNumber, sessions, lectureGroup = 1) => ({ type: 'Lab', groupNumber, lectureGroup, maxCapacity: 20, sessions });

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
      lecture([at('Tuesday', 1, 'H15')], 2),
      tutorial(22, [at('Tuesday', 3, 'C6.301')], 2),
    ],
  },
  {
    code: 'DMET 501',
    instructors: ['rana.adly@guc.edu.eg'],
    slots: [
      lecture([at('Saturday', 2, 'H13')]),
      tutorial(1, [at('Saturday', 4, 'C6.202')]),
      tutorial(2, [at('Saturday', 3, 'C6.208')]),
      lecture([at('Tuesday', 4, 'H15')], 2),
      tutorial(22, [at('Tuesday', 5, 'C6.302')], 2),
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
      lecture([at('Wednesday', 3, 'H15')], 2),
      tutorial(22, [at('Wednesday', 4, 'C6.303')], 2),
      lab(22, [at('Wednesday', 5, 'C7.303')], 2),
    ],
  },
  {
    code: 'CSEN 503',
    instructors: ['hesham.kamel@guc.edu.eg'],
    slots: [
      lecture([at('Sunday', 2, 'H14')]),
      tutorial(1, [at('Monday', 3, 'C6.204')]),
      tutorial(2, [at('Monday', 4, 'C6.210')]),
      lecture([at('Thursday', 1, 'H15')], 2),
      tutorial(22, [at('Thursday', 2, 'C6.304')], 2),
    ],
  },
  {
    code: 'CSEN 605',
    instructors: ['hesham.kamel@guc.edu.eg'],
    slots: [
      lecture([at('Monday', 1, 'H13')]),
      tutorial(1, [at('Monday', 4, 'C6.205')]),
      tutorial(2, [at('Monday', 3, 'C6.211')]),
      lecture([at('Thursday', 3, 'H15')], 2),
      tutorial(22, [at('Thursday', 4, 'C6.305')], 2),
    ],
  },
  {
    code: 'CSEN 502',
    instructors: ['amr.fathy@guc.edu.eg', 'nadia.samir@guc.edu.eg'],
    slots: [
      lecture([at('Monday', 2, 'H13'), at('Wednesday', 1, 'H13')]),
      tutorial(1, [at('Wednesday', 2, 'C6.206')]),
      tutorial(2, [at('Tuesday', 2, 'C6.212')]),
      // Unused group that meets with Lecture 1 — lecture-pairing shows the conflict; Admins are notified
      tutorial(3, [at('Wednesday', 1, 'C6.213')]),
      lecture([at('Saturday', 5, 'H15'), at('Sunday', 5, 'H15')], 2),
      tutorial(22, [at('Thursday', 5, 'C6.306')], 2),
    ],
  },
].map((offering) => ({ ...offering, eligibleGroups: [{ major: 'CS', semester: 5 }] }));

// Templates are chosen by tutorial; the lecture group is worked out from it (Tutorial 22 -> Group 2).
// Tutorial 2 (Group 1) is left without a template, so the Coordinator can still create one (req 28)
export const templates = [
  { major: 'CS', semester: 5, tutorialGroup: 1, students: ['64-10458', '64-10972'] },
  { major: 'CS', semester: 5, tutorialGroup: 22, students: ['64-18105'] },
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
    // Yasmine processed this schedule before removal. Ahmed and the Coordinator retain the history.
    studentId: '64-16702', status: 'Processed', processedDaysAgo: 14,
    groups: ['CSEN 605 Lecture 1', 'CSEN 605 Tutorial 1'],
  },
  {
    // Laila Ibrahim: final, so she can also download and print it
    studentId: '64-14421',
    status: 'Processed',
    groups: ['DMET 501 Lecture 1', 'DMET 501 Tutorial 1', 'CSEN 605 Lecture 1', 'CSEN 605 Tutorial 2', 'CSEN 502 Lecture 1', 'CSEN 502 Tutorial 1'],
  },
];

