// Sample in-app notifications (req 5) for every role. userEmail must match a user in users.js.
export const notifications = [
  // Advising students
  { userEmail: 'nour.adel@student.guc.edu.eg', message: 'Your schedule is ready for review. Check your lecture, tutorial and lab slots before the advising deadline.', isRead: false, date: '2026-10-08T09:30:00Z' },
  { userEmail: 'nour.adel@student.guc.edu.eg', message: 'Your extra-hours request was approved by the Coordinator. Choose to pay now or add it to your next installment.', isRead: false, date: '2026-10-05T14:10:00Z' },
  { userEmail: 'nour.adel@student.guc.edu.eg', message: 'Your slot-change request for CSEN 501 tutorial was approved.', isRead: true, date: '2026-09-28T11:00:00Z' },
  { userEmail: 'bassel.abouyoussef@student.guc.edu.eg', message: 'A refund of EGP 1,600 was added to your wallet.', isRead: false, date: '2026-08-27T12:05:00Z' },
  { userEmail: 'bassel.abouyoussef@student.guc.edu.eg', message: 'Your advisor submitted your graduation plan for Coordinator approval.', isRead: true, date: '2026-08-20T10:00:00Z' },

  // Normal students
  { userEmail: 'ali.mahmoud@student.guc.edu.eg', message: 'A whole-schedule swap request matching your group is now open.', isRead: false, date: '2026-10-07T16:45:00Z' },
  { userEmail: 'ali.mahmoud@student.guc.edu.eg', message: 'Your processed schedule for Winter 2026 is available.', isRead: true, date: '2026-09-30T08:00:00Z' },

  // Advisor
  { userEmail: 'rania.fouad@guc.edu.eg', message: 'Nour Adel submitted a slot-change request.', isRead: false, date: '2026-10-06T13:20:00Z' },
  { userEmail: 'rania.fouad@guc.edu.eg', message: 'You were assigned a new advising student: Nour Adel.', isRead: true, date: '2026-09-15T09:00:00Z' },

  // Coordinator
  { userEmail: 'tarek.hosny@guc.edu.eg', message: 'A new extra-hours request requires your decision.', isRead: false, date: '2026-10-08T10:15:00Z' },
  { userEmail: 'tarek.hosny@guc.edu.eg', message: 'A graduation plan was submitted and is awaiting your review.', isRead: false, date: '2026-10-02T12:30:00Z' },

  // Administrator
  { userEmail: 'mona.abdelrahman@guc.edu.eg', message: 'Welcome to Diwan. Course offerings for Winter 2026 are ready to publish.', isRead: false, date: '2026-10-01T08:00:00Z' },
];
