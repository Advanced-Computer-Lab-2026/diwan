// Req 79-82: advising students whose schedules (in the term open for advising) show every case of the
// schedule lifecycle. Each case has its own student, so testing one case does not use up another.
// Reset just this data with `npm run seed:lifecycle`.
//
// Log in as Rania Fouad (rania.fouad@guc.edu.eg, their Advisor) or the Coordinator, open Students, pick the
// student, then Draft schedule, and look at "Validation and processing". Students log in with the seed password.
//
//   Case  Student                     Step                      What it shows
//   Req 79: validation
//   A     Mostafa Lotfy  64-19001     Draft                     Several blocking issues: missing groups, prerequisite, unpublished, no offering, clash
//   B     Hana Wael      64-19008     Draft                     A mandatory course that is offered but missing (blocking) and one not offered (note)
//   C     Ali Kamal      64-19009     Draft                     Group mix-ups: two tutorials, a tutorial of another lecture, a group of a course not in the draft
//   D     Nadine Sherif  64-19010     Draft                     An over-full group (more students than seats, from bad data)
//   E     Tarek Mansour  64-19011     Draft                     Over the credit-hour allowance; extra hours approved but not paid, so they do not count
//   F     Laila Samir    64-19012     Draft                     The same hours, but the extra hours were deferred, so they count: no issue
//   G     Amr Gamal      64-19013     Draft                     An empty draft (no courses yet)
//   H     Dalia Hesham   64-19014     Draft                     Only a note (a mandatory course not offered): Mark ready still works
//   Req 80: Ready for Student Review
//   I     Rana Samy      64-19002     Draft                     Complete and valid: Mark ready for review works
//   Req 81: processing
//   J     Youssef Nabil  64-19003     Ready for Student Review  Nothing pending: Process works; the student sees it and can request a slot change
//   K     Mai Hossam     64-19004     Ready for Student Review  Blocked by a pending slot-change request
//   L     Karim Wahba    64-19005     Ready for Student Review  Blocked by an extra-hours payment choice
//   M     Fady Nabil     64-19015     Ready for Student Review  Blocked by a request waiting for Coordinator approval
//   N     Reem Ashraf    64-19016     Ready for Student Review  A course was unpublished after it was marked ready: processing is refused
//   Req 82: reopening
//   O     Omar Fathy     64-19006     Processed                 Reopen (a reason is required); the student can download it
//   P     Salma Adel     64-19007     Draft (reopened)          The reopen reason in the history; hidden from the student
//   Q     Ziad Fouad     64-19017     Processed                 Processed again after an earlier reopening: the history is kept

// Offerings for CS semester 3 courses that no other seed offers in the open advising term.
// Times avoid each other, so a complete schedule has no clash unless a case asks for one.
// These land in the open advising term (usually Spring). Do not reuse CSEN 605 / CSEN 503 /
// CSEN 703 here — Sherif's and Rania's exit-exam demos need those courses unpublished in nextTerms.
const at = (...sessions) => sessions.map(([day, startTime, endTime, room]) => ({ day, startTime, endTime, room }));
export const lifecycleOfferings = [
  {
    code: 'CSEN 301', isPublished: true,
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: at(['Thursday', '08:15', '09:45', 'H18']) },
      { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, maxCapacity: 25, sessions: at(['Thursday', '10:00', '11:30', 'C3.101']) },
      { type: 'Tutorial', groupNumber: 2, lectureGroup: 1, maxCapacity: 25, sessions: at(['Sunday', '11:45', '13:15', 'C3.104']) },
      { type: 'Lab', groupNumber: 1, lectureGroup: 1, maxCapacity: 20, sessions: at(['Thursday', '11:45', '13:15', 'C3.201']) },
      // Meets at the same time as Lecture 1, to show a clash
      { type: 'Lab', groupNumber: 2, lectureGroup: 1, maxCapacity: 20, sessions: at(['Thursday', '08:15', '09:45', 'C3.202']) },
      // One seat only, to show an over-full group
      { type: 'Lab', groupNumber: 3, lectureGroup: 1, maxCapacity: 1, sessions: at(['Sunday', '13:45', '15:15', 'C3.203']) },
    ],
  },
  {
    code: 'MATH 301', isPublished: true,
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: at(['Wednesday', '08:15', '09:45', 'H18'], ['Wednesday', '10:00', '11:30', 'H18']) },
      { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, maxCapacity: 25, sessions: at(['Wednesday', '11:45', '13:15', 'C3.102'], ['Wednesday', '13:45', '15:15', 'C3.102']) },
      { type: 'Lecture', groupNumber: 2, maxCapacity: 120, sessions: at(['Tuesday', '08:15', '09:45', 'H19'], ['Tuesday', '10:00', '11:30', 'H19']) },
      // Belongs to Lecture 2, to show a tutorial taken with the wrong lecture
      { type: 'Tutorial', groupNumber: 2, lectureGroup: 2, maxCapacity: 25, sessions: at(['Tuesday', '11:45', '13:15', 'C3.103'], ['Tuesday', '13:45', '15:15', 'C3.103']) },
    ],
  },
  {
    code: 'DE 303', isPublished: true,
    slots: [{ type: 'Lecture', groupNumber: 1, maxCapacity: 60, sessions: at(['Saturday', '08:15', '09:45', 'H19'], ['Saturday', '10:00', '11:30', 'H19']) }],
  },
  {
    code: 'PHYSt 301', isPublished: true,
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: at(['Saturday', '11:45', '13:15', 'H19'], ['Saturday', '13:45', '15:15', 'H19']) },
      { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, maxCapacity: 25, sessions: at(['Sunday', '08:15', '09:45', 'C3.105']) },
    ],
  },
  {
    // A lab-only course, so its lab belongs to no lecture group
    code: 'PHYSp 301', isPublished: true,
    slots: [{ type: 'Lab', groupNumber: 1, maxCapacity: 20, sessions: at(['Sunday', '10:00', '11:30', 'C3.204']) }],
  },
  {
    // Not published, to show the "unpublished offering" issue (cases A and N)
    code: 'ELCT 301', isPublished: false,
    slots: [{ type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: at(['Tuesday', '15:45', '17:15', 'H18']) }],
  },
];

// Every lifecycle student passed these unless a case says otherwise, so CSEN 301 and MATH 301 meet their prerequisites
export const passedCourses = ['CSEN 102', 'CSEN 202', 'MATH 103', 'MATH 203'];

const student = (fullName, email, studentId, extra = {}) => ({
  fullName, email: `${email}@student.guc.edu.eg`, studentId, major: 'CS', currentSemester: 3, gpa: 2.1, completedHours: 56,
  advisingReasons: ['transfer'], advisorEmail: 'rania.fouad@guc.edu.eg', isActive: true, ...extra,
});

// Groups are "<course code> <type> <group number>"
const COMPLETE = ['CSEN 301 Lecture 1', 'CSEN 301 Tutorial 1', 'CSEN 301 Lab 1', 'MATH 301 Lecture 1', 'MATH 301 Tutorial 1'];
const BASE_COURSES = ['CSEN 301', 'MATH 301'];
// A semester 8 student (allowance 24) taking 25 credit hours
const HEAVY = {
  profile: { currentSemester: 8, gpa: 2.4, completedHours: 170 },
  passed: [...passedCourses, 'PHYS 101', 'PHYS 202'],
  courses: [...BASE_COURSES, 'DE 303', 'PHYSt 301', 'PHYSp 301'],
  groups: [...COMPLETE, 'DE 303 Lecture 1', 'PHYSt 301 Lecture 1', 'PHYSt 301 Tutorial 1', 'PHYSp 301 Lab 1'],
};

export const lifecycleCases = [
  // Req 79: validation
  {
    case: 'A', ...student('Mostafa Lotfy', 'mostafa.lotfy', '64-19001'),
    // Missing CSEN 202 makes CSEN 301 fail its prerequisites; CPS 402 has no offering; ELCT 301 is unpublished
    passed: ['CSEN 102', 'MATH 103', 'MATH 203'],
    courses: [...BASE_COURSES, 'ELCT 301', 'CPS 402'],
    groups: ['CSEN 301 Lecture 1', 'CSEN 301 Lab 2', 'MATH 301 Lecture 1'],
    status: 'Draft',
  },
  {
    case: 'B', ...student('Hana Wael', 'hana.wael', '64-19008'),
    // DE 303 is offered but not in the draft (blocking); CPS 402 is not offered this term (note)
    failed: ['DE 303', 'CPS 402'],
    courses: BASE_COURSES, groups: COMPLETE, status: 'Draft',
  },
  {
    case: 'C', ...student('Ali Kamal', 'ali.kamal', '64-19009'),
    courses: BASE_COURSES,
    groups: [
      'CSEN 301 Lecture 1', 'CSEN 301 Tutorial 1', 'CSEN 301 Tutorial 2', 'CSEN 301 Lab 1',
      'MATH 301 Lecture 1', 'MATH 301 Tutorial 2', 'DE 303 Lecture 1',
    ],
    status: 'Draft',
  },
  {
    case: 'D', ...student('Nadine Sherif', 'nadine.sherif', '64-19010'),
    courses: BASE_COURSES,
    groups: ['CSEN 301 Lecture 1', 'CSEN 301 Tutorial 1', 'CSEN 301 Lab 3', 'MATH 301 Lecture 1', 'MATH 301 Tutorial 1'],
    // Written past the seat rule, as if the group was over-filled by a manual database edit
    overfilled: ['CSEN 301 Lab 3'],
    status: 'Draft',
  },
  {
    case: 'E', ...student('Tarek Mansour', 'tarek.mansour', '64-19011', HEAVY.profile),
    passed: HEAVY.passed, courses: HEAVY.courses, groups: HEAVY.groups, status: 'Draft',
    // Req 87: approval alone activates nothing, so the limit stays 24
    extraHours: { course: 'PHYSp 301', settlement: 'Awaiting Payment Choice' },
  },
  {
    case: 'F', ...student('Laila Samir', 'laila.samir', '64-19012', HEAVY.profile),
    passed: HEAVY.passed, courses: HEAVY.courses, groups: HEAVY.groups, status: 'Draft',
    // Req 91-92: deferred extra hours are active, so the limit becomes 24 + 2
    extraHours: { course: 'PHYSp 301', settlement: 'Deferred to Next Installment' },
  },
  { case: 'G', ...student('Amr Gamal', 'amr.gamal', '64-19013'), courses: [], groups: [], status: 'Draft' },
  {
    case: 'H', ...student('Dalia Hesham', 'dalia.hesham', '64-19014'),
    failed: ['CPS 402'], courses: BASE_COURSES, groups: COMPLETE, status: 'Draft',
  },
  // Req 80
  { case: 'I', ...student('Rana Samy', 'rana.samy', '64-19002'), courses: BASE_COURSES, groups: COMPLETE, status: 'Draft' },
  // Req 81
  { case: 'J', ...student('Youssef Nabil', 'youssef.nabil', '64-19003'), courses: BASE_COURSES, groups: COMPLETE, status: 'Ready for Student Review' },
  {
    case: 'K', ...student('Mai Hossam', 'mai.hossam', '64-19004'), courses: BASE_COURSES, groups: COMPLETE, status: 'Ready for Student Review',
    pendingSlotChange: { group: 'MATH 301 Tutorial 1', note: 'The Wednesday tutorial clashes with my part-time job.' },
  },
  {
    case: 'L', ...student('Karim Wahba', 'karim.wahba', '64-19005'), courses: BASE_COURSES, groups: COMPLETE, status: 'Ready for Student Review',
    extraHours: { course: 'PHYSp 301', settlement: 'Awaiting Payment Choice' },
  },
  {
    case: 'M', ...student('Fady Nabil', 'fady.nabil', '64-19015'),
    failed: ['CPS 402'], courses: BASE_COURSES, groups: COMPLETE, status: 'Ready for Student Review',
    pendingRemoval: { course: 'CPS 402', reason: 'First-makeup eligibility', note: 'The student will sit the first makeup exam instead of retaking CPS 402.' },
  },
  {
    case: 'N', ...student('Reem Ashraf', 'reem.ashraf', '64-19016'),
    // ELCT 301 was published when the schedule was marked ready, and unpublished afterwards
    courses: [...BASE_COURSES, 'ELCT 301'], groups: [...COMPLETE, 'ELCT 301 Lecture 1'], status: 'Ready for Student Review',
  },
  // Req 82
  { case: 'O', ...student('Omar Fathy', 'omar.fathy', '64-19006'), courses: BASE_COURSES, groups: COMPLETE, status: 'Processed' },
  {
    case: 'P', ...student('Salma Adel', 'salma.adel', '64-19007'), courses: BASE_COURSES, groups: COMPLETE, status: 'Draft',
    reopened: [{ reason: 'The MATH 301 tutorial room changed, so the schedule needs checking again.', daysAgo: 1 }],
  },
  {
    case: 'Q', ...student('Ziad Fouad', 'ziad.fouad', '64-19017'), courses: BASE_COURSES, groups: COMPLETE, status: 'Processed',
    reopened: [{ reason: 'The student asked to move to the Wednesday MATH 301 tutorial after processing.', daysAgo: 5 }],
  },
];
