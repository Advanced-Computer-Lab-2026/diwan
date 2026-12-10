import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bookingBlocker,
  bookingCutoff,
  cairoDateTime,
  formatSlot,
  isWithinNotice,
  newSlotProblem,
  officeHourMessages,
  slotStatus,
} from './office-hours.js';

const at = (iso) => new Date(iso);

test('Cairo dates and times become the right instant, in winter and summer time', () => {
  // Winter: Cairo is UTC+2
  assert.equal(cairoDateTime('2026-12-14', '10:30').toISOString(), '2026-12-14T08:30:00.000Z');
  // Summer time: Cairo is UTC+3
  assert.equal(cairoDateTime('2026-07-14', '10:30').toISOString(), '2026-07-14T07:30:00.000Z');
  assert.equal(cairoDateTime('2026-12-14', '00:00').toISOString(), '2026-12-13T22:00:00.000Z');
});

test('booking closes exactly 12 hours before the start', () => {
  const startsAt = at('2026-12-14T08:00:00.000Z');
  assert.equal(bookingCutoff(startsAt).toISOString(), '2026-12-13T20:00:00.000Z');
  assert.equal(isWithinNotice(startsAt, at('2026-12-13T20:00:00.000Z')), false);
  assert.equal(isWithinNotice(startsAt, at('2026-12-13T20:00:01.000Z')), true);
});

test('the status is worked out from the times and the booking', () => {
  const now = at('2026-12-10T10:00:00.000Z');
  const slot = { startsAt: at('2026-12-14T08:00:00.000Z'), endsAt: at('2026-12-14T08:30:00.000Z'), bookedBy: null };
  assert.equal(slotStatus(slot, now), 'Free');
  assert.equal(slotStatus({ ...slot, bookedBy: 'student' }, now), 'Booked');
  assert.equal(slotStatus({ ...slot, bookedBy: 'student' }, at('2026-12-14T08:30:00.000Z')), 'Ended');
});

test('a new slot must be in the future and between 10 minutes and 3 hours long', () => {
  const now = at('2026-12-10T10:00:00.000Z');
  const startsAt = at('2026-12-11T08:00:00.000Z');
  const plus = (minutes) => new Date(startsAt.getTime() + minutes * 60000);
  assert.equal(newSlotProblem({ startsAt, endsAt: plus(30), now }), null);
  assert.equal(newSlotProblem({ startsAt, endsAt: plus(180), now }), null);
  assert.match(newSlotProblem({ startsAt, endsAt: startsAt, now }), /end time must be after/);
  assert.match(newSlotProblem({ startsAt, endsAt: plus(5), now }), /at least 10 minutes/);
  assert.match(newSlotProblem({ startsAt, endsAt: plus(181), now }), /at most 3 hours/);
  assert.match(newSlotProblem({ startsAt: at('2026-12-10T09:00:00.000Z'), endsAt: at('2026-12-10T09:30:00.000Z'), now }), /start in the future/);
});

test('a student can book only one upcoming slot, at least 12 hours ahead', () => {
  const now = at('2026-12-10T10:00:00.000Z');
  const later = { startsAt: at('2026-12-11T10:00:00.000Z') };
  const soon = { startsAt: at('2026-12-10T21:59:00.000Z') };
  assert.equal(bookingBlocker({ slot: later, hasUpcomingBooking: false, now }), null);
  assert.match(bookingBlocker({ slot: later, hasUpcomingBooking: true, now }), /already have an upcoming office hour/);
  assert.match(bookingBlocker({ slot: soon, hasUpcomingBooking: false, now }), /at least 12 hours before/);
});

test('notifications name the student, the day and the time in Cairo', () => {
  const student = { fullName: 'Sara Ali', studentId: '64-12345' };
  const slot = { startsAt: at('2026-12-14T08:00:00.000Z'), endsAt: at('2026-12-14T08:30:00.000Z'), location: 'C7.201' };
  assert.equal(formatSlot(slot), 'Mon, 14 Dec 2026, 10:00-10:30');
  assert.equal(officeHourMessages.booked({ student, slot }).message, 'Sara Ali (64-12345) booked your office hour on Mon, 14 Dec 2026, 10:00-10:30 (C7.201).');
  assert.equal(officeHourMessages.cancelled({ student, slot }).message, 'Sara Ali (64-12345) cancelled their booking for Mon, 14 Dec 2026, 10:00-10:30. The slot is free again.');
});
