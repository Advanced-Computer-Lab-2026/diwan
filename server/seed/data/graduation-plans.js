// Req 103-114: one plan in every status, each for a student of their assigned Advisor.
// returned: a plan the Coordinator rejected, so it is back to a private draft (req 113).
// submittedDaysAgo / decidedDaysAgo: Cairo-facing history times; decided must be after submit.
export const graduationPlans = [
  { studentId: '58-10654', status: 'Draft' },
  {
    // Created by Dina before reassignment; Rania (current advisor) can edit it (reqs 14, 106)
    studentId: '58-18101', status: 'Draft', returned: true,
    createdByEmail: 'dina.mansour@guc.edu.eg',
    responseNote: 'Spread the remaining courses so no term is over the limit, then resubmit.',
    submittedDaysAgo: 24, decidedDaysAgo: 2,
  },
  { studentId: '58-18103', status: 'Submitted', submittedDaysAgo: 1 },
  {
    studentId: '58-10987', status: 'Accepted',
    responseNote: 'The plan completes the remaining requirements within one year.',
    submittedDaysAgo: 8, decidedDaysAgo: 3,
  },
  // Rania Fouad's semester-11 showcase: Draft (exit exam still pending), Accepted (student-visible), Submitted (Coordinator decides)
  { studentId: '58-18201', status: 'Draft' },
  {
    studentId: '58-18202', status: 'Accepted',
    responseNote: 'Accepted: the exit exam covers CSEN 605 and every other course fits.',
    submittedDaysAgo: 5, decidedDaysAgo: 2,
  },
  { studentId: '58-18204', status: 'Submitted', submittedDaysAgo: 1 },
];
