// Req 34-37: rules for whole-schedule swaps between two normal students

const idOf = (value) => String(value?._id ?? value);

// A schedule's course codes as one sorted string, e.g. "CSEN 501,MATH 501"
export const courseCodeKey = (codes) => [...new Set(codes)].sort().join(',');

// Req 37-39: why a request that is no longer Open cannot be acted on, in words the student understands
const CLOSED_REASONS = {
  Completed: 'This swap request was already completed, so it is closed',
  Withdrawn: 'This swap request was withdrawn, so it is closed',
  Expired: 'This swap request expired when the swap deadline passed, so it is closed',
};
export const closedRequestReason = (status) => CLOSED_REASONS[status] ?? 'This swap request is no longer open';

// Req 36-37: why this student cannot complete this swap request right now, or null when they can.
// The same rule decides which open requests a student sees (req 36) and revalidates completion (req 37).
export function findSwapCompletionProblem({ deadlineOpen, request, requesterSchedule, completerSchedule, requesterCodes, completerCodes }) {
  if (!deadlineOpen) return 'The swap deadline has passed';
  if (request.status !== 'Open') return closedRequestReason(request.status);
  const termId = idOf(request.termId);
  if (completerSchedule?.status !== 'Processed' || !completerSchedule.templateId || idOf(completerSchedule.termId) !== termId) {
    return 'You need a processed study-group schedule in the same term to complete a swap';
  }
  if (!request.desiredTemplateIds.some((id) => idOf(id) === idOf(completerSchedule.templateId))) {
    return 'Your study group is not one of the groups this request asks for';
  }
  if (requesterSchedule?.status !== 'Processed' || idOf(requesterSchedule.termId) !== termId
    || idOf(requesterSchedule.templateId) !== idOf(request.currentTemplateId)) {
    return 'The other student is no longer in the group this request offers';
  }
  if (!requesterCodes || courseCodeKey(requesterCodes) !== courseCodeKey(completerCodes ?? [])) {
    return 'Both schedules must have exactly the same courses';
  }
  return null;
}
