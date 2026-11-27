// Req 123: each reopening closes a processed version. The current status determines whether
// there was another processing action after the last reopening.
export const scheduleActivity = (schedule) => {
  const entries = [];
  for (const { reason, reopenedAt, reopenedBy } of schedule.reopenHistory) {
    entries.push(
      { action: 'Processed', staffId: reopenedBy, date: new Date(reopenedAt.getTime() - 86400000) },
      { action: 'Reopened', staffId: reopenedBy, date: reopenedAt, reason },
    );
  }
  if (schedule.status === 'Processed') {
    const assignment = schedule.studentId.advisorHistory?.find(({ assignedAt, endedAt }) =>
      assignedAt <= schedule.updatedAt && (!endedAt || schedule.updatedAt < endedAt));
    entries.push({ action: 'Processed', staffId: assignment?.advisorId ?? schedule.studentId.advisorId, date: schedule.updatedAt });
  }
  return entries;
};
