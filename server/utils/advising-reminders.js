// Req 121: reminders 7, 3 and 1 days before the advising deadline, counted in Cairo calendar days.
// The deadline day itself is still open (like isDeadlineOpen), so "1 day before" is the day before it.
export const REMINDER_DAYS = [7, 3, 1];

const DAY_MS = 86400000;
const cairoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });
const dayNumber = (date) => Date.parse(`${cairoDay.format(new Date(date))}T00:00:00Z`) / DAY_MS;

// Whole Cairo days from `now` to the deadline day: 1 means the deadline is tomorrow, 0 means today
export const daysUntilDeadline = (deadline, now = new Date()) => dayNumber(deadline) - dayNumber(now);

// The reminder due now as { daysBefore, days }, or null. daysBefore is the reminder (7, 3 or 1) and
// days the actual days left. When the server missed a reminder, only the latest one is due.
export const dueReminder = (deadline, now = new Date()) => {
  const days = daysUntilDeadline(deadline, now);
  if (days < 1) return null;
  const daysBefore = REMINDER_DAYS.filter((reminder) => reminder >= days).at(-1);
  return daysBefore ? { daysBefore, days } : null;
};

// The advising students whose schedule for the term is not yet Processed (no schedule, Draft or
// Ready for Student Review), grouped by their assigned advisor
export const summarizeOpenSchedules = (students, schedules) => {
  const statusByStudent = new Map(schedules.map((schedule) => [String(schedule.studentId), schedule.status]));
  const open = students.filter((student) => statusByStudent.get(String(student._id)) !== 'Processed');
  const byAdvisor = new Map();
  for (const student of open) {
    if (!student.advisorId) continue;
    const key = String(student.advisorId);
    byAdvisor.set(key, [...(byAdvisor.get(key) ?? []), student]);
  }
  return { open, byAdvisor, unassigned: open.filter((student) => !student.advisorId) };
};
