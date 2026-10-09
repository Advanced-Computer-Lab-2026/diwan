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
