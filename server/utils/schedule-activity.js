import ScheduleActivity from '../models/schedule-activity.js';

const cairoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });
const cairoTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
// "2026-11-18 17:30" in Cairo time: readable, and Excel reads it as a date and time
const cairoDateTime = (value) => {
  const date = new Date(value);
  return `${cairoDay.format(date)} ${cairoTime.format(date)}`;
};
const ROLE_LABELS = { advisor: 'Advisor', coordinator: 'Coordinator', admin: 'Administrator' };

export const recordScheduleActivity = async ({
  studentId,
  termId,
  action,
  staffId = null,
  reason = null,
}) => {
  if (action === 'Reopened' && !reason) {
    throw new Error('A reopening reason is required');
  }

  const processedCount = await ScheduleActivity.countDocuments({
    studentId,
    termId,
    action: 'Processed',
  });

  // Req 123: version = processing count
  const scheduleVersion = action === 'Processed' ? processedCount + 1 : Math.max(processedCount, 1);

  return ScheduleActivity.create({
    studentId,
    termId,
    action,
    scheduleVersion,
    performedBy: staffId,
    reason: action === 'Reopened' ? reason : null,
  });
};

export const activityDto = (entry) => ({
  id: String(entry._id),
  student: {
    studentId: entry.studentId?.studentId,
    fullName: entry.studentId?.fullName,
  },
  action: entry.action,
  scheduleVersion: entry.scheduleVersion,
  staff: entry.performedBy ? {
    fullName: entry.performedBy.fullName,
    email: entry.performedBy.email,
    role: entry.performedBy.role,
  } : null,
  reason: entry.reason ?? null,
  createdAt: entry.createdAt.toISOString(),
});

export const matchesScheduleActivityFilters = (
  entry,
  { q = '', action, from, to } = {},
) => {
  if (action && entry.action !== action) return false;

  const day = cairoDay.format(entry.createdAt);
  if (from && day < from) return false;
  if (to && day > to) return false;

  const search = q.trim().toLowerCase();
  if (!search) return true;
  return [
    entry.studentId?.studentId,
    entry.performedBy?.fullName,
    entry.performedBy?.email,
  ].some((value) => value && String(value).toLowerCase().includes(search));
};

const csvCell = (value) => {
  const text = value == null ? '' : String(value);
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

const CSV_COLUMNS = [
  ['Student ID', (entry) => entry.student.studentId],
  ['Student name', (entry) => entry.student.fullName],
  ['Action', (entry) => entry.action],
  ['Schedule version', (entry) => entry.scheduleVersion],
  ['Staff name', (entry) => entry.staff?.fullName ?? ''],
  ['Staff email', (entry) => entry.staff?.email ?? ''],
  ['Staff role', (entry) => (entry.staff ? ROLE_LABELS[entry.staff.role] ?? entry.staff.role : '')],
  ['Date and time (Cairo)', (entry) => cairoDateTime(entry.createdAt)],
  ['Reopening reason', (entry) => entry.reason ?? ''],
];

export const scheduleActivityCsv = (entries) => [
  CSV_COLUMNS.map(([header]) => header),
  ...entries.map((entry) => CSV_COLUMNS.map(([, value]) => value(entry))),
].map((row) => row.map(csvCell).join(',')).join('\r\n');
