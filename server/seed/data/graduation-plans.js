// Req 103-114: one plan in every status, each for a student of their assigned Advisor.
// returned: a plan the Coordinator rejected, so it is back to a private draft (req 113).
// submittedDaysAgo / decidedDaysAgo: Cairo-facing history times; decided must be after submit.
export const graduationPlans = [
  { studentId: '58-10654', status: 'Draft', unplacedCourseCode: 'CSEN 605' },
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
  { studentId: '58-18203', status: 'Draft', readyForSubmission: true },
  {
    studentId: '58-18202', status: 'Accepted',
    responseNote: 'Accepted: the exit exam covers CSEN 605 and every other course fits.',
    submittedDaysAgo: 5, decidedDaysAgo: 2,
  },
  { studentId: '58-18204', status: 'Submitted', submittedDaysAgo: 1 },
];

// Published groups for the remaining courses in complete plans. Each pair is two GUC sessions.
// Lab-only courses use both sessions for the same lab group.
export const planOfferings = [
  ['CSEN 1002', 'Spring', 'Saturday', 'late'],
  ['CSEN 1003', 'Spring', 'Sunday', 'late'],
  ['CSEN 1004', 'Spring', 'Tuesday', 'late'],
  ['CSEN 1005', 'Spring', 'Thursday', 'late'],
  ['CHEMt 102', 'Summer', 'Saturday', 'early'],
  ['CSEN 703', 'Winter', 'Saturday', 'early'],
  ['CSEN 901', 'Winter', 'Sunday', 'early'],
  ['CSEN 903', 'Winter', 'Monday', 'early'],
  ['CSEN 909', 'Winter', 'Tuesday', 'early'],
  ['CSEN 910', 'Winter', 'Wednesday', 'early'],
  ['CSEN 911', 'Winter', 'Thursday', 'early'],
  ['DMET 901', 'Winter', 'Saturday', 'late'],
];
