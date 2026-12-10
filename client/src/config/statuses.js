// The badge colour of every status label in the requirements. Labels are written exactly as in
// docs/functional_requirements.md. Add new labels here instead of choosing a tone in a page.
//   success: finished well          info: in progress, waiting on the student or the system
//   warning: needs someone to act   danger: was refused     neutral: closed or inactive
export const STATUS_TONES = Object.freeze({
  // Schedules and workflow (req 6, 31, 80-82)
  'Not Started': 'warning',
  'Not Assigned': 'warning',
  Draft: 'warning',
  'Ready for Student Review': 'info',
  'Change Request Pending': 'warning',
  'Pending Approval': 'warning',
  'Awaiting Payment Choice': 'warning',
  'Deferred to Next Installment': 'info',
  'Ready to Process': 'info',
  Processed: 'success',
  Reopened: 'warning',
  'Schedule Assigned': 'success',

  // Whole-schedule swaps (req 35-39)
  'Swap Request Open': 'info',
  'Swap Completed': 'success',
  'Swap Withdrawn': 'neutral',
  'Swap Expired': 'neutral',
  Open: 'info',
  Completed: 'success',
  Expired: 'neutral',

  // Requests and decisions (req 40-48, 64-69, 83-88, 107-115)
  Pending: 'warning',
  // Awaits a decision — same tone family as Pending, distinct from Accepted/Approved green
  Submitted: 'warning',
  Approved: 'success',
  Accepted: 'success',
  Rejected: 'danger',
  Withdrawn: 'neutral',

  // Payments and financial records (req 90-102)
  Paid: 'success',
  Failed: 'warning',
  Cancelled: 'neutral',
  Refunded: 'neutral',
  'Refund requested': 'warning',
  'Cancellation requested': 'warning',

  // Publication and accounts
  Published: 'success',
  Unpublished: 'neutral',
  Active: 'info',
  Deactivated: 'warning',

  // Academic standing (req 59, 118)
  Probation: 'warning',
  Good: 'success',

  // Advisor office hours (Sprint 3)
  Free: 'info',
  Booked: 'success',
  Ended: 'neutral',
});
