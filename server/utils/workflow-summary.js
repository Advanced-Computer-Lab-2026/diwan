

/**
 * Stub for Req 6: Calculates the current workflow status of a student.
 * TODO: Implement logic based on schedules, requests, and payments.
 */
export function getWorkflowSummary(student) {
  return {
    status: 'Not Started',
    blockingStep: null,
    pendingRequestType: null,
    updatedAt: student.updatedAt,
  };
}
