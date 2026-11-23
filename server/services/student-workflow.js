import { isDeadlineOpen } from '../validators/catalogue-validators.js';

// Req 6: every workflow status by student type. 'Not Assigned' covers a Normal Student with no
// schedule yet (Sprint 1 decision).
export const WORKFLOW_STATUSES = Object.freeze({
  Normal: Object.freeze([
    'Not Assigned', 'Schedule Assigned', 'Swap Request Open', 'Swap Completed', 'Swap Withdrawn', 'Swap Expired',
  ]),
  Advising: Object.freeze([
    'Not Started', 'Draft', 'Ready for Student Review', 'Change Request Pending', 'Pending Approval',
    'Awaiting Payment Choice', 'Deferred to Next Installment', 'Ready to Process', 'Processed', 'Reopened',
  ]),
});

// Req 6: the step the student's workflow is waiting on
export const BLOCKING_STEPS = Object.freeze({
  assignGroup: 'Coordinator must assign a group',
  swapMatch: 'Swap acceptance by a matching student',
  assignAdvisor: 'Advisor assignment',
  courseSelection: 'Advisor course selection',
  studentReview: 'Student review',
  slotChangeDecision: 'Slot-change decision',
  coordinatorApproval: 'Coordinator approval',
  paymentChoice: 'Student payment choice',
  processing: 'Schedule processing',
  none: 'None',
});

const status = (workflowStatus, blockingStep) => ({ workflowStatus, blockingStep });
const UNAVAILABLE = status(null, null);

const swapWorkflowStatuses = {
  Open: status('Swap Request Open', BLOCKING_STEPS.swapMatch),
  Completed: status('Swap Completed', BLOCKING_STEPS.none),
  Withdrawn: status('Swap Withdrawn', BLOCKING_STEPS.none),
  Expired: status('Swap Expired', BLOCKING_STEPS.none),
};

const newestFirst = (events) => [...events].sort((first, second) => new Date(second.createdAt) - new Date(first.createdAt));

function latestStatePerReference(events) {
  const latest = new Map();
  newestFirst(events).forEach((event) => {
    const referenceId = event.referenceId ?? 'schedule';
    if (!latest.has(referenceId)) latest.set(referenceId, event);
  });
  return [...latest.values()];
}

const latestOpenState = (events, activeStates) => newestFirst(latestStatePerReference(events))
  .find((event) => activeStates.includes(event.state));

// Convert stored action records into inputs for the status resolver. The final workflow status
// itself is never stored. `term` supplies the deadlines that close a step without an action.
export function getWorkflowContext(events, schedule, term = null) {
  const byScope = (scope) => events.filter((event) => event.scope === scope);
  const latestSwap = newestFirst(latestStatePerReference(byScope('swap')))[0];
  const pendingChange = latestOpenState(byScope('changeRequest'), ['Pending']);
  const pendingApproval = latestOpenState(byScope('approval'), ['Pending']);
  const paymentDecision = latestOpenState(byScope('paymentChoice'), [
    'Awaiting Payment Choice',
    'Deferred to Next Installment',
  ]);
  const latestReview = newestFirst(byScope('studentReview'))[0];
  const latestLifecycle = newestFirst(byScope('scheduleLifecycle'))[0];
  const latestValidation = newestFirst(byScope('validation'))[0];
  let swapStatus = latestSwap?.state ?? null;
  // Req 38: an open request expires once the swap deadline day has passed, even before a swap
  // endpoint records the Expired event
  if (swapStatus === 'Open' && term?.swapDeadline && !isDeadlineOpen(term.swapDeadline)) swapStatus = 'Expired';

  return {
    swapRequest: swapStatus ? { status: swapStatus } : null,
    changeRequestStatus: pendingChange?.state ?? null,
    approvalStatus: pendingApproval?.state ?? null,
    paymentChoice: paymentDecision?.state ?? null,
    studentReviewed: latestReview?.state === 'Reviewed',
    // Req 6: student review ends when the advising deadline day has passed (req 40 closes
    // slot-change requests then), so the schedule is Ready to Process
    reviewWindowClosed: Boolean(term?.advisingDeadline && !isDeadlineOpen(term.advisingDeadline)),
    // Req 82: Reopened lasts until the draft is validated and marked ready again
    wasReopened: Boolean(
      latestLifecycle?.state === 'Reopened'
      && schedule?.status === 'Draft'
      && (!latestValidation || new Date(latestLifecycle.createdAt) >= new Date(latestValidation.createdAt)),
    ),
    isValid: latestValidation?.state === 'Valid',
  };
}

export function getWorkflowLastUpdated(schedule, events) {
  const timestamps = [schedule?.updatedAt, ...events.map((event) => event.createdAt)]
    .filter(Boolean)
    .map((value) => new Date(value).getTime());
  return timestamps.length ? new Date(Math.max(...timestamps)) : null;
}

// Sprint 1 decision: a Normal Student's schedule counts as assigned once processed, or once it
// has a group template and slots
const hasAssignedGroup = (schedule) => schedule.status === 'Processed' || Boolean(
  schedule.status === 'Ready for Student Review' && schedule.templateId && schedule.slotIds?.length,
);

function getAdvisingScheduleStep(schedule, workflow) {
  if (schedule.status === 'Draft') return status('Draft', BLOCKING_STEPS.courseSelection);
  if (workflow.studentReviewed || workflow.reviewWindowClosed) {
    return status('Ready to Process', BLOCKING_STEPS.processing);
  }
  return status('Ready for Student Review', BLOCKING_STEPS.studentReview);
}

// Req 6: workflow is derived from the current term's schedule and its related action records
export function getWorkflowStatus(student, schedule, workflow = {}) {
  if (student.studentType === 'Normal') {
    if (!schedule) return status('Not Assigned', BLOCKING_STEPS.assignGroup);
    if (!hasAssignedGroup(schedule)) return UNAVAILABLE;
    return swapWorkflowStatuses[workflow.swapRequest?.status]
      ?? status('Schedule Assigned', BLOCKING_STEPS.none);
  }

  if (!schedule) {
    return status('Not Started', student.advisorId ? BLOCKING_STEPS.courseSelection : BLOCKING_STEPS.assignAdvisor);
  }
  if (!['Draft', 'Ready for Student Review', 'Processed'].includes(schedule.status)) return UNAVAILABLE;
  if (schedule.status === 'Processed') return status('Processed', BLOCKING_STEPS.none);
  if (workflow.wasReopened) return status('Reopened', BLOCKING_STEPS.courseSelection);
  if (workflow.changeRequestStatus === 'Pending') {
    return status('Change Request Pending', BLOCKING_STEPS.slotChangeDecision);
  }
  if (workflow.approvalStatus === 'Pending') return status('Pending Approval', BLOCKING_STEPS.coordinatorApproval);
  if (workflow.paymentChoice === 'Awaiting Payment Choice') {
    return status('Awaiting Payment Choice', BLOCKING_STEPS.paymentChoice);
  }
  const scheduleStep = getAdvisingScheduleStep(schedule, workflow);
  // A deferral settles the payment, so the schedule's own next step is what remains
  if (workflow.paymentChoice === 'Deferred to Next Installment') {
    return status('Deferred to Next Installment', scheduleStep.blockingStep);
  }
  return scheduleStep;
}
