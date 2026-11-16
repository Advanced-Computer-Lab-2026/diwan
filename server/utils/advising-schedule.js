// Req 63: returns why this mandatory selection is not allowed, or null when it is
export const mandatorySelectionIssue = ({ candidates, offeredCourseIds, selectedIds, allowance }) => {
  const byId = new Map(candidates.map((candidate) => [candidate.course.id, candidate]));
  if (selectedIds.some((id) => !byId.has(id))) return 'Only mandatory courses of this student can be selected here';
  if (selectedIds.some((id) => !offeredCourseIds.includes(id))) return 'A selected course has no published offering in this term';
  if (allowance == null) return 'This student has no credit-hour allowance in their current semester';
  const hours = selectedIds.reduce((total, id) => total + byId.get(id).course.creditHours, 0);
  return hours > allowance
    ? `The selected courses need ${hours} credit hours but the student is allowed ${allowance}`
    : null;
};
