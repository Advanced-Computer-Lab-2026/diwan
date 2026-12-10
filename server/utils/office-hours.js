import { cairoDayStart } from './cairo-day.js';

// Advisor office hours (Sprint 3): advisors publish dated slots, their advising students book them.
// Plain values only, so the rules are easy to test.

// Sprint 3 decision: a slot is booked or cancelled at least 12 hours before it starts
export const BOOKING_NOTICE_HOURS = 12;
const HOUR = 60 * 60 * 1000;
export const MIN_SLOT_MINUTES = 10;
export const MAX_SLOT_MINUTES = 180;

// "2026-12-14" + "10:30" in Cairo time -> the instant. Egypt changes its clocks at midnight, so a
// day's start plus the minutes is exact for office hours.
export const cairoDateTime = (day, time) => {
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(cairoDayStart(day).getTime() + (hours * 60 + minutes) * 60000);
};

// The last moment a slot can still be booked or cancelled
export const bookingCutoff = (startsAt) => new Date(new Date(startsAt).getTime() - BOOKING_NOTICE_HOURS * HOUR);
export const isWithinNotice = (startsAt, now = new Date()) => now > bookingCutoff(startsAt);
// Filter value: slots that start at least 12 hours from now
export const earliestBookableStart = (now = new Date()) => new Date(now.getTime() + BOOKING_NOTICE_HOURS * HOUR);

// Never stored: worked out from the times and the booking
export const slotStatus = (slot, now = new Date()) => {
  if (new Date(slot.endsAt) <= now) return 'Ended';
  return slot.bookedBy ? 'Booked' : 'Free';
};

// Why a new slot is invalid, or null
export const newSlotProblem = ({ startsAt, endsAt, now = new Date() }) => {
  const minutes = (endsAt - startsAt) / 60000;
  if (minutes <= 0) return 'The end time must be after the start time.';
  if (minutes < MIN_SLOT_MINUTES) return `An office hour must be at least ${MIN_SLOT_MINUTES} minutes long.`;
  if (minutes > MAX_SLOT_MINUTES) return `An office hour can be at most ${MAX_SLOT_MINUTES / 60} hours long.`;
  if (startsAt <= now) return 'An office hour must start in the future.';
  return null;
};

// Why the student cannot book this free slot, or null
export const bookingBlocker = ({ slot, hasUpcomingBooking, now = new Date() }) => {
  if (hasUpcomingBooking) return 'You already have an upcoming office hour. Cancel it to book another one.';
  if (isWithinNotice(slot.startsAt, now)) return `Office hours must be booked at least ${BOOKING_NOTICE_HOURS} hours before they start.`;
  return null;
};

const dayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Africa/Cairo' });

// "Mon, 14 Dec 2026, 10:00-10:30" in Cairo time, for notifications
export const formatSlot = ({ startsAt, endsAt }) =>
  `${dayFormat.format(new Date(startsAt))}, ${timeFormat.format(new Date(startsAt))}-${timeFormat.format(new Date(endsAt))}`;

// Notification wording. These are not req 117-121 events, so they go through notify() directly.
export const officeHourMessages = {
  booked: ({ student, slot }) => ({
    subject: 'An advising student booked your office hour',
    message: `${student.fullName} (${student.studentId}) booked your office hour on ${formatSlot(slot)}${slot.location ? ` (${slot.location})` : ''}.`,
  }),
  cancelled: ({ student, slot }) => ({
    subject: 'An office hour booking was cancelled',
    message: `${student.fullName} (${student.studentId}) cancelled their booking for ${formatSlot(slot)}. The slot is free again.`,
  }),
};
