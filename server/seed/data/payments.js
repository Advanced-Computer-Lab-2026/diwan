// Req 90-102, 127: approved extra-hours requests settled in every way the payment feature allows.
// The seed creates each request as approved, then settles it. Amounts come from the course's hours.
// settlement: wallet-paid | gateway-paid | gateway-failed | gateway-cancelled | deferred
// reversal: the Advisor's cancellation request; with decision, the Coordinator has already acted on it
// daysAgo: how many Cairo days before today the financial record is dated, so the date filter can be tried
export const settledExtraHoursRequests = [
  {
    studentId: '58-18101', courseCode: 'CSEN 401', settlement: 'gateway-paid', daysAgo: 21,
    reversal: { note: 'The student moved this course to next year.', decision: 'Refunded', responseNote: 'Refunded to the wallet.' },
  },
  // Paid with the refund credited by the line above (EGP 4,000 back for a repeated course, EGP 3,200 paid for a new one)
  { studentId: '58-18101', courseCode: 'CSEN 403', settlement: 'wallet-paid', daysAgo: 14 },
  { studentId: '58-18103', courseCode: 'CSEN 401', settlement: 'deferred', daysAgo: 10 },
  {
    studentId: '58-10321', courseCode: 'CSEN 401', settlement: 'deferred', daysAgo: 7,
    reversal: { note: 'The student no longer needs the extra course.', decision: 'Cancelled', responseNote: 'Removed from the next installment.' },
  },
  { studentId: '58-10654', courseCode: 'CSEN 401', settlement: 'gateway-failed', daysAgo: 4 },
  // Waiting for the Coordinator to refund it
  { studentId: '58-10765', courseCode: 'CSEN 401', settlement: 'gateway-paid', daysAgo: 2, reversal: { note: 'The student withdrew from the course.' } },
  // Clean gateway Paid (no reversal) so a normal paid receipt can be opened
  { studentId: '64-14421', courseCode: 'CSEN 401', settlement: 'gateway-paid', daysAgo: 1 },
  { studentId: '64-11872', courseCode: 'DMET 501', settlement: 'gateway-cancelled', daysAgo: 0 },
  // Nour Adel's money history: a declined gateway payment she can retry (req 93), and a deferred charge her
  // advisor asked to cancel and the Coordinator removed (req 102). Neither leaves extra hours active.
  { studentId: '64-11872', courseCode: 'DMET 502', settlement: 'gateway-failed', daysAgo: 3 },
  {
    studentId: '64-11872', courseCode: 'CSEN 503', settlement: 'deferred', daysAgo: 16,
    reversal: { note: 'The student dropped the course before the term started.', decision: 'Cancelled', responseNote: 'Removed from the next installment.' },
  },
];
