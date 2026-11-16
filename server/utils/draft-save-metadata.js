const ISO_TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{3}))?(?:Z|[+-]\d{2}:\d{2})$/;

// Req 74: expose stored save metadata without coercing booleans or numbers into dates.
export const getDraftSaveMetadata = (schedule) => {
  const value = schedule?.updatedAt;
  let savedAt = value instanceof Date ? new Date(value) : null;
  const match = typeof value === 'string' && ISO_TIMESTAMP.exec(value);
  if (match) {
    const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number);
    const calendar = new Date(0);
    calendar.setUTCFullYear(year, month - 1, day);
    calendar.setUTCHours(hour, minute, second, Number(match[7] ?? 0));
    if (calendar.getUTCFullYear() === year && calendar.getUTCMonth() === month - 1 && calendar.getUTCDate() === day &&
        calendar.getUTCHours() === hour && calendar.getUTCMinutes() === minute && calendar.getUTCSeconds() === second) {
      savedAt = new Date(value);
    }
  }
  return {
    id: schedule?._id == null ? null : String(schedule._id),
    lastSavedAt: savedAt && Number.isFinite(savedAt.getTime()) ? savedAt.toISOString() : null,
  };
};
