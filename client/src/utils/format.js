// Display formats shared by every page. Dates are always shown in Cairo time.
const TIME_ZONE = 'Africa/Cairo';
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TIME_ZONE });
const dateTimeFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: TIME_ZONE });
const moneyFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const isValidDate = (value) => value != null && value !== '' && Number.isFinite(new Date(value).getTime());

// "3 Nov 2026"
export const formatDate = (value) => (isValidDate(value) ? dateFormat.format(new Date(value)) : 'Not available');

// "3 Nov 2026, 14:05"
export const formatDateTime = (value) => (isValidDate(value) ? dateTimeFormat.format(new Date(value)) : 'Not available');

// "EGP 1,000.00"
export const formatEgp = (amount) => (Number.isFinite(Number(amount)) && amount !== null && amount !== '' ? `EGP ${moneyFormat.format(Number(amount))}` : 'Not available');

// "1 credit hour", "6 credit hours"
export const formatCreditHours = (hours) => `${hours} credit ${hours === 1 ? 'hour' : 'hours'}`;

// "Group 1 · Tutorial 8" (GUC groups: the lecture group and one of its tutorials)
export const formatGroupName = ({ lectureGroup, tutorialGroup }) =>
  (lectureGroup ? `Group ${lectureGroup} · Tutorial ${tutorialGroup}` : `Tutorial ${tutorialGroup}`);

// "1 student", "3 students": a count with the right plural (wording review item 3)
export const formatCount = (count, singular, plural = `${singular}s`) => `${count} ${Number(count) === 1 ? singular : plural}`;

// Req 59: the five advising reasons, worded as in the requirement
export const ADVISING_REASON_LABELS = Object.freeze({
  probation: 'Probation',
  failedCourses: 'More than two failed courses in a season',
  unattendedCourses: 'Unattended courses',
  undeclaredMajor: 'Undeclared CS or DMET major',
  transfer: 'Transfer from another major or university',
});
export const formatAdvisingReasons = (reasons) => (reasons ?? []).map((reason) => ADVISING_REASON_LABELS[reason] ?? reason).join(', ');

// "Mon 14 Dec 2026, 10:00–10:30" (Sprint 3 office hours: one slot in Cairo time)
const slotDayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: TIME_ZONE });
const slotTimeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TIME_ZONE });
export const formatTimeSlot = (start, end) => (isValidDate(start) && isValidDate(end)
  ? `${slotDayFormat.format(new Date(start)).replace(',', '')}, ${slotTimeFormat.format(new Date(start))}–${slotTimeFormat.format(new Date(end))}`
  : 'Not available');
