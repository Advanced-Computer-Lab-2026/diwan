// Req 103-114: one plan in every status, each for a student of their assigned Advisor.
// returned: a plan the Coordinator rejected, so it is back to a private draft (req 113).
export const graduationPlans = [
  { studentId: '58-10654', status: 'Draft' },
  { studentId: '58-18101', status: 'Draft', returned: true, responseNote: 'Spread the remaining courses so no term is over the limit, then resubmit.' },
  { studentId: '58-18103', status: 'Submitted' },
  { studentId: '58-10987', status: 'Accepted', responseNote: 'The plan completes the remaining requirements within one year.' },
];
