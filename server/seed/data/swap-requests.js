// Req 35-39: CS semester 5 study groups 2 and 3 next to the existing group 1, students placed in
// them, and swap requests that show every case. Each scenario uses its own students so testing one
// does not use up another. Reset just this data with `npm run seed:swaps`.
//
// Groups are CS semester 5 study-group numbers; people are student IDs. Log in with the seed password.
//
//   Scenario                                     Log in as                          Expected
//   A  Accept a request (one wanted group)       Mohamed Asser 64-18105 (group 2)   Sees Ziad's request (offers 1, wants 2) and Karim's
//   B  A request that wants two groups           Hassan Fathy  64-18125 (group 3)   Sees Karim's (offers 1, wants 2 or 3) and Omar's (offers 2, wants 3)
//   C  Blocked by your own open request          Omar Elsawaf  64-18106 (group 2)   Sees Ziad's request but Accept is disabled
//   D  Withdraw your own open request            Omar Elsawaf  64-18106             My requests: one Open row with Withdraw
//   E  Submit a new request                      Farida Ashraf 64-18124 (group 2)   No open request yet: the form is ready
//   F  Requests for someone else's group only    Malak Ayman   64-10972 (group 1)   Sees Nour's request (offers 3, wants 1)
//   G  History: completed on both sides          Salma Hany    64-18123 (group 1)   My requests: Completed, "You moved into group 1"
//                                                Youssef Tarek 64-18121 (group 2)   My requests: "You accepted"
//   H  History: withdrawn and expired            Hassan Fathy / Malak Ayman         Withdrawn and Expired rows, no Withdraw button
//   I  No study group                            Ali Mahmoud   67-10112             "No study group yet"

// Group 3 needs Tutorial 3 (and Lab 3) in every CS semester 5 course; times avoid groups 1 and 2's days
const at = (day, startTime, endTime, room) => ({ day, startTime, endTime, room });
export const groupThreeSlots = [
  { code: 'MATH 501', type: 'Tutorial', sessions: [at('Tuesday', '08:15', '09:45', 'C6.301')] },
  { code: 'DMET 501', type: 'Tutorial', sessions: [at('Tuesday', '10:00', '11:30', 'C6.302')] },
  { code: 'CSEN 501', type: 'Tutorial', sessions: [at('Tuesday', '11:45', '13:15', 'C6.303')] },
  { code: 'CSEN 501', type: 'Lab', sessions: [at('Tuesday', '13:45', '15:15', 'C7.303')] },
  { code: 'CSEN 503', type: 'Tutorial', sessions: [at('Thursday', '08:15', '09:45', 'C6.304')] },
  { code: 'CSEN 605', type: 'Tutorial', sessions: [at('Thursday', '10:00', '11:30', 'C6.305')] },
  { code: 'CSEN 502', type: 'Tutorial', sessions: [at('Thursday', '11:45', '13:15', 'C6.306')] },
].map((slot) => ({ ...slot, groupNumber: 3, lectureGroup: 1, maxCapacity: slot.type === 'Lab' ? 20 : 25 }));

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

// Where every swap student is right now. Group 1 also holds the students seedSchedules puts there.
export const swapPlacements = [
  { studyGroup: 1, students: ['64-10458', '64-10972', '64-18122', '64-18123'] },
  { studyGroup: 2, students: ['64-18105', '64-18106', '64-18124', '64-18121'] },
  { studyGroup: 3, students: ['64-18120', '64-18125'] },
];

// The completed request already happened, so the placements above are its result:
// Salma moved from group 2 into group 1, and Youssef from group 1 into group 2.
export const swapRequests = [
  { scenario: 'A', studentId: '64-10458', currentGroup: 1, desiredGroups: [2], status: 'Open', daysAgo: 1 },
  { scenario: 'B', studentId: '64-18122', currentGroup: 1, desiredGroups: [2, 3], status: 'Open', daysAgo: 2 },
  { scenario: 'C', studentId: '64-18106', currentGroup: 2, desiredGroups: [3], status: 'Open', daysAgo: 3 },
  { scenario: 'F', studentId: '64-18120', currentGroup: 3, desiredGroups: [1], status: 'Open', daysAgo: 1 },
  { scenario: 'G', studentId: '64-18123', currentGroup: 2, desiredGroups: [1], status: 'Completed', completedBy: '64-18121', completedGroup: 1, daysAgo: 6 },
  { scenario: 'H', studentId: '64-18125', currentGroup: 3, desiredGroups: [2], status: 'Withdrawn', daysAgo: 8 },
  // From an earlier swap window that closed before the deadline was moved for this demo
  { scenario: 'H', studentId: '64-10972', currentGroup: 1, desiredGroups: [3], status: 'Expired', daysAgo: 30 },
];

// Keeps the Winter swap window open for the demo (seed.js sets it to the term start)
export const SWAP_WINDOW_DAYS = 14;
