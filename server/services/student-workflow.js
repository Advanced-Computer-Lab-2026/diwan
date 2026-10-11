export const sprintOneWorkflowStates = {
  Normal: ['Not Assigned', 'Schedule Assigned'],
  Advising: ['Not Started', 'Draft', 'Ready for Student Review', 'Processed'],
};

// Sprint 1 reads use only the unique current term's schedule, not action events.
export function getSprintOneWorkflowStages(hasCurrentTerm) {
  return [
    { $set: {
      workflowStatus: hasCurrentTerm ? { $switch: {
        branches: [
          { case: { $and: [
            { $eq: ['$studentType', 'Normal'] },
            { $eq: [{ $ifNull: ['$schedule', null] }, null] },
          ] }, then: 'Not Assigned' },
          { case: { $and: [
            { $eq: ['$studentType', 'Advising'] },
            { $eq: [{ $ifNull: ['$schedule', null] }, null] },
          ] }, then: 'Not Started' },
          { case: { $eq: ['$studentType', 'Advising'] }, then: { $switch: {
            branches: sprintOneWorkflowStates.Advising.slice(1).map((status) => ({
              case: { $eq: ['$schedule.status', status] }, then: status,
            })),
            default: null,
          } } },
          { case: { $and: [
            { $eq: ['$studentType', 'Normal'] },
            { $or: [
              { $eq: ['$schedule.status', 'Processed'] },
              { $and: [
                { $eq: ['$schedule.status', 'Ready for Student Review'] },
                { $ne: [{ $ifNull: ['$schedule.templateId', null] }, null] },
                { $gt: [{ $size: { $ifNull: ['$schedule.slotIds', []] } }, 0] },
              ] },
            ] },
          ] }, then: 'Schedule Assigned' },
        ], default: null,
      } } : null,
      lastUpdated: { $max: ['$updatedAt', '$createdAt', ...(hasCurrentTerm ? ['$schedule.updatedAt'] : [])] },
    } },
    { $set: {
      blockingStep: { $switch: {
        branches: [
          { case: { $eq: ['$workflowStatus', 'Not Assigned'] }, then: 'Coordinator must assign a group' },
          { case: { $eq: ['$workflowStatus', 'Not Started'] }, then: { $cond: [
            { $eq: [{ $ifNull: ['$advisorId', null] }, null] }, 'Advisor assignment', 'Advisor course selection',
          ] } },
          { case: { $eq: ['$workflowStatus', 'Draft'] }, then: 'Advisor course selection' },
          { case: { $eq: ['$workflowStatus', 'Ready for Student Review'] }, then: 'Student review' },
          { case: { $in: ['$workflowStatus', ['Processed', 'Schedule Assigned']] }, then: 'None' },
        ], default: null,
      } },
    } },
  ];
}

// Legacy full resolver awaits Sprint 2 sources; it is not used by directory reads.
const swapWorkflowStatuses = {
  Open: {
    workflowStatus: 'Swap Request Open',
    blockingStep: 'Student must complete or withdraw the swap request',
  },
  Completed: { workflowStatus: 'Swap Completed', blockingStep: null },
  Withdrawn: { workflowStatus: 'Swap Withdrawn', blockingStep: null },
  Expired: { workflowStatus: 'Swap Expired', blockingStep: null },
};

const advisingWorkflowStatuses = {
  NotStarted: { workflowStatus: 'Not Started', blockingStep: 'Advisor must start the draft' },
  Draft: { workflowStatus: 'Draft', blockingStep: 'Advisor must complete the draft' },
  ReadyForStudentReview: {
    workflowStatus: 'Ready for Student Review',
    blockingStep: 'Student must review the schedule',
  },
  ChangeRequestPending: {
    workflowStatus: 'Change Request Pending',
    blockingStep: 'Advisor or Coordinator must review the change request',
  },
  PendingApproval: {
    workflowStatus: 'Pending Approval',
    blockingStep: 'Coordinator must review the pending request',
  },
  AwaitingPaymentChoice: {
    workflowStatus: 'Awaiting Payment Choice',
    blockingStep: 'Student must choose a payment option',
  },
  DeferredToNextInstallment: {
    workflowStatus: 'Deferred to Next Installment',
    blockingStep: null,
  },
  ReadyToProcess: {
    workflowStatus: 'Ready to Process',
    blockingStep: 'Advisor or Coordinator must process the schedule',
  },
  Processed: { workflowStatus: 'Processed', blockingStep: null },
  Reopened: {
    workflowStatus: 'Reopened',
    blockingStep: 'Advisor or Coordinator must update the schedule',
  },
};

function newestFirst(events) {
  return [...events].sort((first, second) => new Date(second.createdAt) - new Date(first.createdAt));
}

function latestStatePerReference(events) {
  const latest = new Map();
  newestFirst(events).forEach((event) => {
    const referenceId = event.referenceId ?? 'schedule';
    if (!latest.has(referenceId)) latest.set(referenceId, event);
  });
  return [...latest.values()];
}

function latestOpenState(events, activeStates) {
  return newestFirst(latestStatePerReference(events))
    .find((event) => activeStates.includes(event.state));
}

// Convert stored action records into inputs for the status resolver. The final
// workflow status itself is never stored.
export function getWorkflowContext(events, schedule) {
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

  return {
    swapRequest: latestSwap ? { status: latestSwap.state } : null,
    changeRequestStatus: pendingChange?.state ?? null,
    approvalStatus: pendingApproval?.state ?? null,
    paymentChoice: paymentDecision?.state ?? null,
    studentReviewed: latestReview?.state === 'Reviewed',
    wasReopened: Boolean(
      latestLifecycle?.state === 'Reopened'
      && schedule?.status === 'Draft'
      && new Date(latestLifecycle.createdAt) >= new Date(schedule.updatedAt),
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

// Workflow is derived from the current term's schedule and its related action records.
export function getWorkflowStatus(student, schedule, workflow = {}) {
  if (student.studentType === 'Normal') {
    if (!schedule) {
      return {
        workflowStatus: 'Not Assigned',
        blockingStep: 'Coordinator must assign a group',
      };
    }

    const swapStatus = workflow.swapRequest?.status;
    if (swapStatus && swapWorkflowStatuses[swapStatus]) {
      return swapWorkflowStatuses[swapStatus];
    }

    return { workflowStatus: 'Schedule Assigned', blockingStep: null };
  }

  if (!schedule) return advisingWorkflowStatuses.NotStarted;
  if (schedule.status === 'Processed') return advisingWorkflowStatuses.Processed;

  if (workflow.wasReopened && schedule.status === 'Draft') {
    return advisingWorkflowStatuses.Reopened;
  }
  if (workflow.changeRequestStatus === 'Pending') {
    return advisingWorkflowStatuses.ChangeRequestPending;
  }
  if (workflow.approvalStatus === 'Pending') {
    return advisingWorkflowStatuses.PendingApproval;
  }
  if (workflow.paymentChoice === 'Awaiting Payment Choice') {
    return advisingWorkflowStatuses.AwaitingPaymentChoice;
  }
  if (workflow.paymentChoice === 'Deferred to Next Installment') {
    return advisingWorkflowStatuses.DeferredToNextInstallment;
  }
  if (schedule.status === 'Draft') return advisingWorkflowStatuses.Draft;
  if (schedule.status === 'Ready for Student Review' && !workflow.studentReviewed) {
    return advisingWorkflowStatuses.ReadyForStudentReview;
  }
  if (workflow.isValid && workflow.studentReviewed) {
    return advisingWorkflowStatuses.ReadyToProcess;
  }

  return advisingWorkflowStatuses.Draft;
}
