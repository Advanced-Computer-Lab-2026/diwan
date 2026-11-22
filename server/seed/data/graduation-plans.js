// Req 103-114: one plan in every status, each for a student of their assigned Advisor.
// returned: a plan the Coordinator rejected, so it is back to a private draft (req 113).
// submittedDaysAgo / decidedDaysAgo: Cairo-facing history times; decided must be after submit.
export const graduationPlans = [
  { studentId: '58-10654', status: 'Draft' },
  {
    studentId: '58-18101', status: 'Draft', returned: true,
    responseNote: 'Spread the remaining courses so no term is over the limit, then resubmit.',
    submittedDaysAgo: 6, decidedDaysAgo: 2,
  },
  { studentId: '58-18103', status: 'Submitted', submittedDaysAgo: 1 },
  {
    studentId: '58-10987', status: 'Accepted',
    responseNote: 'The plan completes the remaining requirements within one year.',
    submittedDaysAgo: 8, decidedDaysAgo: 3,
  },
  // Rania Fouad's student: CSEN 301 is covered by her approved exit exam, so it is left out of the plan (req 107)
  {
    studentId: '58-18202', status: 'Accepted',
    responseNote: 'Accepted: the exit exam covers CSEN 301 and every other course fits.',
    submittedDaysAgo: 5, decidedDaysAgo: 2,
  },
];
