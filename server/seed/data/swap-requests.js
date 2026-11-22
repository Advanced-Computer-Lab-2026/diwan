// Req 35-39: CS semester 5 Group 1 · Tutorial 4 next to the seeded Group 1 · Tutorial 1 and Group 2 · Tutorial 22,
// students placed in them, and swap requests that show every case. Each scenario uses its own students so testing
// one does not use up another. Reset just this data with `npm run seed:swaps`.
//
// Groups are CS semester 5 tutorial numbers: T1 and T4 are in Group 1 (Lecture 1), T22 is in Group 2 (Lecture 2).
// People are student IDs. Log in with the seed password.
//
//   Scenario                                     Log in as                         Expected
//   A  Accept a request (one wanted group)       Mohamed Asser 64-18105 (T22)      Sees Ziad's request (offers T1, wants T22) and Karim's
//   B  A request that wants two groups           Hassan Fathy  64-18125 (T4)       Sees Karim's (offers T1, wants T22 or T4) and Omar's (offers T22, wants T4)
//   C  Blocked by your own open request          Omar Elsawaf  64-18106 (T22)      Sees Ziad's request but Accept is disabled
//   D  Withdraw your own open request            Omar Elsawaf  64-18106            My requests: one Open row with Withdraw
//   E  Submit a new request                      Farida Ashraf 64-18124 (T22)      No open request yet: the form is ready
//   F  Requests for someone else's group only    Malak Ayman   64-10972 (T1)       Sees Nour's request (offers T4, wants T1)
//   G  History: completed on both sides          Salma Hany    64-18123 (T1)       My requests: Completed, "You moved into Group 1 · Tutorial 1"
//                                                Youssef Tarek 64-18121 (T22)      My requests: "You accepted"
//   H  History: withdrawn and expired            Hassan Fathy / Malak Ayman        Withdrawn and Expired rows, no Withdraw button
//   I  No group                                  Ali Mahmoud   67-10112            "No group yet"
//   J  Your own history (and still free to       Mohamed Asser 64-18105 (primary)  My requests: Expired, Completed ("You moved into
//      accept others' requests, scenario A)                                       Group 2 · Tutorial 22"), and Withdrawn

// Tutorial 4 (and Lab 4) in every CS semester 5 course, in Lecture 1; Tuesday and Thursday avoid Lecture 1's days.
// (Tutorial 3 is taken: the slot-change seed creates it.)
const at = (day, startTime, endTime, room) => ({ day, startTime, endTime, room });
export const tutorialFourSlots = [
  { code: 'MATH 501', type: 'Tutorial', sessions: [at('Tuesday', '08:15', '09:45', 'C6.301')] },
  { code: 'DMET 501', type: 'Tutorial', sessions: [at('Tuesday', '10:00', '11:30', 'C6.302')] },
  { code: 'CSEN 501', type: 'Tutorial', sessions: [at('Tuesday', '11:45', '13:15', 'C6.303')] },
  { code: 'CSEN 501', type: 'Lab', sessions: [at('Tuesday', '13:45', '15:15', 'C7.303')] },
  { code: 'CSEN 503', type: 'Tutorial', sessions: [at('Thursday', '08:15', '09:45', 'C6.304')] },
  { code: 'CSEN 605', type: 'Tutorial', sessions: [at('Thursday', '10:00', '11:30', 'C6.305')] },
  { code: 'CSEN 502', type: 'Tutorial', sessions: [at('Thursday', '11:45', '13:15', 'C6.306')] },
].map((slot) => ({ ...slot, groupNumber: 4, lectureGroup: 1, maxCapacity: slot.type === 'Lab' ? 20 : 25 }));

// New normal students, created with the seed password
const student = (fullName, email, studentId, gpa) => ({ fullName, email: `${email}@student.guc.edu.eg`, studentId, major: 'CS', currentSemester: 5, gpa, completedHours: 110, isActive: true });
export const swapStudents = [
  student('Nour Khaled', 'nour.khaled', '64-18120', 1.9),
  student('Youssef Tarek', 'youssef.tarek', '64-18121', 2.4),
  student('Karim Adel', 'karim.adel', '64-18122', 2.1),
  student('Salma Hany', 'salma.hany', '64-18123', 1.6),
  student('Farida Ashraf', 'farida.ashraf', '64-18124', 2.8),
  student('Hassan Fathy', 'hassan.fathy', '64-18125', 2.2),
];

// Where every swap student is right now, by tutorial group. Tutorial 1 also holds the students seedSchedules puts there.
export const swapPlacements = [
  { tutorialGroup: 1, students: ['64-10458', '64-10972', '64-18122', '64-18123'] },
  { tutorialGroup: 22, students: ['64-18105', '64-18106', '64-18124', '64-18121'] },
  { tutorialGroup: 4, students: ['64-18120', '64-18125'] },
];

// The completed request already happened, so the placements above are its result:
// Salma moved from Tutorial 22 into Tutorial 1, and Youssef from Tutorial 1 into Tutorial 22.
//
// Two swap windows in the Winter term: the first closed EXPIRED_AFTER_DAYS_AGO days ago, so its open
// requests expired the next day; the Administrator then extended the swap deadline (req 17; the seed sets
// it SWAP_WINDOW_DAYS from today), and every later request belongs to that second window.
export const swapRequests = [
  { scenario: 'A', studentId: '64-10458', currentGroup: 1, desiredGroups: [22], status: 'Open', daysAgo: 1 },
  { scenario: 'B', studentId: '64-18122', currentGroup: 1, desiredGroups: [22, 4], status: 'Open', daysAgo: 2 },
  { scenario: 'C', studentId: '64-18106', currentGroup: 22, desiredGroups: [4], status: 'Open', daysAgo: 3 },
  { scenario: 'F', studentId: '64-18120', currentGroup: 4, desiredGroups: [1], status: 'Open', daysAgo: 1 },
  { scenario: 'G', studentId: '64-18123', currentGroup: 22, desiredGroups: [1], status: 'Completed', completedBy: '64-18121', completedGroup: 1, daysAgo: 6 },
  { scenario: 'H', studentId: '64-18125', currentGroup: 4, desiredGroups: [22], status: 'Withdrawn', daysAgo: 8 },
  // First window: still open when its deadline passed
  { scenario: 'H', studentId: '64-10972', currentGroup: 1, desiredGroups: [4], status: 'Expired', daysAgo: 17 },
  // Mohamed Asser's history: a request that expired with the first window, then, in the extended window, one that
  // moved him from Tutorial 1 into Tutorial 22 (Ziad moved the other way and later asked to come back, scenario A),
  // then a withdrawn attempt to leave Tutorial 22 again
  { scenario: 'J', studentId: '64-18105', currentGroup: 1, desiredGroups: [4], status: 'Expired', daysAgo: 18 },
  { scenario: 'J', studentId: '64-18105', currentGroup: 1, desiredGroups: [22], status: 'Completed', completedBy: '64-10458', completedGroup: 22, daysAgo: 12 },
  { scenario: 'J', studentId: '64-18105', currentGroup: 22, desiredGroups: [4], status: 'Withdrawn', daysAgo: 5 },
];

// Keeps the Winter swap window open for the demo (seed.js sets it to the term start)
export const SWAP_WINDOW_DAYS = 14;
// The first window's deadline: requests from before it that were still open expired the next day
export const EXPIRED_AFTER_DAYS_AGO = 17;
