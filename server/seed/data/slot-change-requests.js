// Req 40-48: requests in every status, across three advisors, with dates spread out so search
// and the status, advisor, course and submission-date filters each return a different subset.
// Groups are "<course code> <type> <group number>" on the Winter offerings from schedules.js.

// Extra groups the schedule seed does not create. Tutorial 3 of CSEN 503 has one seat, and a
// schedule below takes it, so that alternative shows zero seats remaining.
export const extraGroups = [
  {
    code: 'MATH 501', type: 'Tutorial', groupNumber: 3, lectureGroup: 1, maxCapacity: 25,
    sessions: [{ day: 'Tuesday', startTime: '10:00', endTime: '11:30', room: 'C6.221' }],
  },
  {
    code: 'CSEN 503', type: 'Tutorial', groupNumber: 3, lectureGroup: 1, maxCapacity: 1,
    sessions: [{ day: 'Wednesday', startTime: '10:00', endTime: '11:30', room: 'C6.220' }],
  },
  {
    // Omar and Hassan can both move here. The first approval fills the last seat.
    code: 'CSEN 503', type: 'Tutorial', groupNumber: 5, lectureGroup: 1, maxCapacity: 1,
    sessions: [{ day: 'Sunday', startTime: '15:45', endTime: '17:15', room: 'C6.222' }],
  },
];

// Ready for Student Review, so these students can still submit a new request.
// Omar (64-10234, Rania Fouad) already has a Winter schedule.
export const reviewSchedules = [
  { studentId: '61-10561', groups: ['MATH 501 Lecture 1', 'MATH 501 Tutorial 3', 'DMET 501 Lecture 1', 'DMET 501 Tutorial 2'] },
  // CSEN 503 Tutorial 3 is the one-seat group; keep its lecture so the schedule is complete
  { studentId: '61-13390', groups: ['CSEN 605 Lecture 1', 'CSEN 605 Tutorial 1', 'CSEN 503 Lecture 1', 'CSEN 503 Tutorial 3'] },
  // Nour Adel is Rania's second student, so her own list is not only Omar.
  // MATH 501 / DMET 501 leave room for an approved move and a withdrawn request without clashes.
  { studentId: '64-11872', groups: ['CSEN 501 Lecture 1', 'CSEN 501 Tutorial 2', 'CSEN 501 Lab 2', 'MATH 501 Lecture 1', 'MATH 501 Tutorial 2', 'DMET 501 Lecture 1', 'DMET 501 Tutorial 1'] },
  // Hussein Elrayes is Sherif's second student.
  { studentId: '61-18102', groups: ['CSEN 605 Lecture 1', 'CSEN 605 Tutorial 2'] },
  // Ahmed Makhlouf is Dina's third student. The approved move below changes his tutorial.
  { studentId: '58-18103', groups: ['MATH 501 Lecture 1', 'MATH 501 Tutorial 2'] },
  // Khaled Zaki: Ready schedule so he has a Pending request he can decide
  { studentId: '58-10987', groups: ['CSEN 503 Lecture 1', 'CSEN 503 Tutorial 2', 'DMET 501 Lecture 1', 'DMET 501 Tutorial 1'] },
];

// An approved request has already moved the student. The request keeps the old group.
export const appliedMoves = [
  { studentId: '64-10234', from: 'MATH 501 Tutorial 2', to: 'MATH 501 Tutorial 1' },
  { studentId: '64-11872', from: 'MATH 501 Tutorial 2', to: 'MATH 501 Tutorial 1' },
  { studentId: '58-18103', from: 'MATH 501 Tutorial 2', to: 'MATH 501 Tutorial 1' },
];

export const slotChangeRequests = [
  {
    // Clear alternative (Tutorial 1 has seats and does not clash) and a full alternative (Tutorial 3).
    studentId: '64-10234', group: 'CSEN 503 Tutorial 2', daysAgo: 1, status: 'Pending',
    note: 'Monday late afternoon is difficult. Tutorial 1 would be better.',
  },
  {
    // An alternative tutorial meets at the same time as this student's lab.
    studentId: '64-10234', group: 'CSEN 501 Tutorial 1', daysAgo: 3, status: 'Pending',
    note: 'Can I move tutorials without moving my lab?',
  },
  {
    // An alternative lab meets at the same time as this student's tutorial.
    studentId: '64-10234', group: 'CSEN 501 Lab 1', daysAgo: 4, status: 'Pending',
    note: 'I would prefer a different lab if it fits my tutorial.',
  },
  {
    // A lecture change request.
    studentId: '64-10234', group: 'CSEN 501 Lecture 1', daysAgo: 6, status: 'Pending',
    note: 'Is there an earlier lecture group?',
  },
  {
    studentId: '64-10234', group: 'MATH 501 Tutorial 2', replacement: 'MATH 501 Tutorial 1',
    daysAgo: 21, status: 'Approved',
    note: 'Saturday early afternoon works better than late afternoon.',
    responseNote: 'Moved to Tutorial 1. It does not clash with the rest of the schedule.',
  },
  {
    // Sherif's student. Tutorial 1 is free of clashes and still has seats.
    studentId: '61-10561', group: 'DMET 501 Tutorial 2', daysAgo: 0, status: 'Pending',
    note: 'I would prefer the later Saturday tutorial.',
  },
  {
    studentId: '61-10561', group: 'MATH 501 Tutorial 3', daysAgo: 18, status: 'Rejected',
    decidedBy: 'coordinator',
    note: 'Tuesday morning clashes with work.',
    responseNote: 'Tutorial 1 clashes with DMET 501, so this request is rejected.',
  },
  {
    // The request was withdrawn before the schedule was processed.
    studentId: '64-14421', group: 'CSEN 605 Tutorial 2', daysAgo: 8, status: 'Withdrawn',
    note: 'I would like the later Monday tutorial.',
  },
  {
    studentId: '61-13390', group: 'CSEN 605 Tutorial 1', daysAgo: 12, status: 'Withdrawn',
    note: 'I submitted this by mistake.',
  },
  {
    // Rania Fouad. A second student, a pending request on her own schedule.
    studentId: '64-11872', group: 'CSEN 501 Tutorial 2', daysAgo: 2, status: 'Pending',
    note: 'I can no longer attend the Sunday tutorial.',
  },
  {
    // Withdrawn before the pending request above, so Rania and Nour also see a withdrawal (req 119)
    studentId: '64-11872', group: 'CSEN 501 Tutorial 2', daysAgo: 6, status: 'Withdrawn',
    note: 'I found a way to attend the Sunday tutorial after all.',
  },
  {
    studentId: '64-11872', group: 'CSEN 501 Lecture 1', daysAgo: 9, status: 'Rejected',
    note: 'Can the lecture move to another day?',
    responseNote: 'The other lecture group does not fit the requested times.',
  },
  {
    // Approved move already applied (see appliedMoves), so Nour's history has every status
    studentId: '64-11872', group: 'MATH 501 Tutorial 2', replacement: 'MATH 501 Tutorial 1',
    daysAgo: 14, status: 'Approved',
    note: 'Saturday early afternoon works better than late afternoon.',
    responseNote: 'Moved to Tutorial 1. It does not clash with the rest of the schedule.',
  },
  {
    studentId: '64-11872', group: 'DMET 501 Tutorial 1', daysAgo: 11, status: 'Withdrawn',
    note: 'I no longer need a different tutorial for this course.',
  },
  {
    // Sherif Galal. Withdrawn, so his students cover pending, rejected and withdrawn.
    studentId: '61-18102', group: 'CSEN 605 Tutorial 2', daysAgo: 5, status: 'Withdrawn',
    note: 'I no longer need a different tutorial.',
  },
  {
    // Dina Mansour. Approved, so her students cover pending, withdrawn and approved.
    studentId: '58-18103', group: 'MATH 501 Tutorial 2', replacement: 'MATH 501 Tutorial 1',
    daysAgo: 11, status: 'Approved',
    note: 'Saturday early afternoon is better.',
    responseNote: 'Moved to Tutorial 1.',
  },
  {
    // Khaled Zaki. A rejected lecture change.
    studentId: '58-10987', group: 'CSEN 503 Lecture 1', daysAgo: 15, status: 'Rejected',
    note: 'I need a different lecture day.',
    responseNote: 'The other lecture group does not fit the requested times.',
  },
  {
    // Khaled Zaki. Pending with a clear alternative (Tutorial 1), so his list has something to decide.
    studentId: '58-10987', group: 'CSEN 503 Tutorial 2', daysAgo: 1, status: 'Pending',
    note: 'Monday late afternoon is difficult. Tutorial 1 would be better.',
  },
];
