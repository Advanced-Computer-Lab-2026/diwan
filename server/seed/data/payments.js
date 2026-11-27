// Req 90-102, 127: approved extra-hours requests settled in every way the payment feature allows.
// The seed creates each request as approved, then settles it. Amounts come from the course's hours.
// settlement: wallet-paid | gateway-paid | gateway-failed | gateway-cancelled | gateway-pending | deferred
// reversal: the Advisor's cancellation request; with decision, the Coordinator has already acted on it
// daysAgo: how many Cairo days before today the financial record is dated, so the date filter can be tried
export const settledExtraHoursRequests = [
  // Karim can spend this refund on his later CSEN 401 approval, down to a zero balance.
  {
    studentId: '61-13390', courseCode: 'CSEN 401', settlement: 'gateway-paid', daysAgo: 30,
    reversal: { note: 'The student postponed registration.', decision: 'Refunded', responseNote: 'Returned to the student wallet.' },
  },
  // Dalia's bachelor companions are activated through settlement.
  { studentId: '58-18204', courseCode: 'HUMA 1001', settlement: 'deferred', daysAgo: 8 },
  { studentId: '58-18204', courseCode: 'CSEN 1001', settlement: 'gateway-paid', daysAgo: 7 },
  {
    studentId: '58-18101', courseCode: 'CSEN 401', settlement: 'gateway-paid', daysAgo: 21,
    reversal: { note: 'The student moved this course to next year.', decision: 'Refunded', responseNote: 'Refunded to the wallet.' },
  },
  // Paid with the refund credited by the line above (EGP 4,000 back for a repeated course, EGP 3,200 paid for a new one)
  { studentId: '58-18101', courseCode: 'CSEN 403', settlement: 'wallet-paid', daysAgo: 14 },
  {
    studentId: '58-18103', courseCode: 'CSEN 401', settlement: 'deferred', daysAgo: 10,
    reversal: { note: 'Please remove the extra-hours charge from the next installment.' },
  },
  {
    studentId: '58-10321', courseCode: 'CSEN 901', season: 'Winter', settlement: 'deferred', daysAgo: 7,
    reversal: { note: 'The student no longer needs the extra course.', decision: 'Cancelled', responseNote: 'Removed from the next installment.' },
  },
  { studentId: '58-10654', courseCode: 'CSEN 901', season: 'Winter', settlement: 'gateway-failed', daysAgo: 4 },
  // Waiting for the Coordinator to refund it
  { studentId: '58-10765', courseCode: 'CSEN 901', season: 'Winter', settlement: 'gateway-paid', daysAgo: 2, reversal: { note: 'The student withdrew from the course.' } },
  // Clean gateway Paid (no reversal) so a normal paid receipt can be opened
  { studentId: '64-14421', courseCode: 'CSEN 401', settlement: 'gateway-paid', daysAgo: 1 },
  { studentId: '64-11872', season: 'Winter', courseCode: 'CHEMt 102', settlement: 'gateway-cancelled', daysAgo: 0 },
  // Nour Adel (primary advising): every settlement state, ordered so her refund funds the later wallet payment. Active hours stay under her 33-hour extra-hours limit.
  {
    studentId: '64-11872', season: 'Winter', courseCode: 'MATH 501', settlement: 'gateway-paid', daysAgo: 18,
    reversal: { note: 'The student dropped Discrete Math.', decision: 'Refunded', responseNote: 'Refunded to the wallet.' },
  },
  // Repeated course (failed PHYSp 301): EGP 1,000 per hour on Nour's own receipts
  { studentId: '64-11872', season: 'Winter', courseCode: 'PHYSp 301', settlement: 'gateway-paid', daysAgo: 15 },
  // Wallet debit after the refund above (EGP 3,200 back, then EGP 3,200 out); Coordinator still has to refund
  { studentId: '64-11872', season: 'Winter', courseCode: 'MATH 501', settlement: 'wallet-paid', daysAgo: 12, reversal: { note: 'The student no longer needs Discrete Math.' } },
  { studentId: '64-11872', season: 'Winter', courseCode: 'DMET 501', settlement: 'gateway-paid', daysAgo: 8 },
  { studentId: '64-11872', season: 'Winter', courseCode: 'CSEN 605', settlement: 'deferred', daysAgo: 6 },
  {
    studentId: '64-11872', season: 'Winter', courseCode: 'CSEN 605', settlement: 'deferred', daysAgo: 16,
    reversal: { note: 'The student dropped the course before the term started.', decision: 'Cancelled', responseNote: 'Removed from the next installment.' },
  },
  { studentId: '64-11872', season: 'Winter', courseCode: 'AS 102', settlement: 'gateway-failed', daysAgo: 3 },
  // In-flight gateway checkout with no session: Cancel (req 93) closes it so the student can retry
  { studentId: '64-11872', season: 'Winter', courseCode: 'CHEMp 102', settlement: 'gateway-pending', daysAgo: 0 },
];
