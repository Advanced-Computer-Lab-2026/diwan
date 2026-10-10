// Sample wallet history (req 89), oldest first per student.
// balanceAfter and the student's walletBalance are calculated by the seed script, so they always add up.
export const walletTransactions = [
  { studentEmail: 'nour.adel@student.guc.edu.eg', type: 'credit', amount: 2400, reference: 'Refund: cancelled extra-hours request EH-2026-003', date: '2026-02-12T10:15:00Z' },
  { studentEmail: 'nour.adel@student.guc.edu.eg', type: 'debit', amount: 1600, reference: 'Payment: extra-hours request EH-2026-011', date: '2026-02-20T13:40:00Z' },
  { studentEmail: 'nour.adel@student.guc.edu.eg', type: 'credit', amount: 1000, reference: 'Refund: cancelled extra-hours request EH-2026-018', date: '2026-06-03T09:05:00Z' },
  { studentEmail: 'nour.adel@student.guc.edu.eg', type: 'debit', amount: 800, reference: 'Payment: extra-hours request EH-2026-024', date: '2026-09-14T11:30:00Z' },

  { studentEmail: 'omar.hassan@student.guc.edu.eg', type: 'credit', amount: 3000, reference: 'Refund: cancelled extra-hours request EH-2026-007', date: '2026-03-01T08:50:00Z' },
  { studentEmail: 'omar.hassan@student.guc.edu.eg', type: 'debit', amount: 3000, reference: 'Payment: extra-hours request EH-2026-015', date: '2026-03-09T15:20:00Z' },

  { studentEmail: 'bassel.abouyoussef@student.guc.edu.eg', type: 'credit', amount: 1600, reference: 'Refund: cancelled extra-hours request EH-2026-021', date: '2026-08-27T12:00:00Z' },
];
