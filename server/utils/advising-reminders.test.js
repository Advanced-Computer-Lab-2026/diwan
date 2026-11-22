import test from 'node:test';
import assert from 'node:assert/strict';
import { daysUntilDeadline, dueReminder, summarizeOpenSchedules } from './advising-reminders.js';

// A deadline stored as Cairo midnight of 10 Nov 2026 (Cairo is UTC+2 in November)
const deadline = new Date('2026-11-09T22:00:00.000Z');
const cairo = (day, time = '12:00') => new Date(`2026-11-${day}T${time}:00+02:00`);

test('counts whole Cairo days to the deadline day', () => {
  assert.equal(daysUntilDeadline(deadline, cairo('03')), 7);
  assert.equal(daysUntilDeadline(deadline, cairo('09')), 1);
  assert.equal(daysUntilDeadline(deadline, cairo('10')), 0);
  // 23:30 and 00:30 Cairo time are different days, whatever the UTC date
  assert.equal(daysUntilDeadline(deadline, cairo('06', '23:30')), 4);
  assert.equal(daysUntilDeadline(deadline, cairo('07', '00:30')), 3);
});

test('reminders are due 7, 3 and 1 days before', () => {
  assert.deepEqual(dueReminder(deadline, cairo('03')), { daysBefore: 7, days: 7 });
  assert.deepEqual(dueReminder(deadline, cairo('07')), { daysBefore: 3, days: 3 });
  assert.deepEqual(dueReminder(deadline, cairo('09')), { daysBefore: 1, days: 1 });
});

test('a missed reminder is caught up, but only the latest one', () => {
  assert.deepEqual(dueReminder(deadline, cairo('05')), { daysBefore: 7, days: 5 });
  assert.deepEqual(dueReminder(deadline, cairo('08')), { daysBefore: 3, days: 2 });
});

test('no reminder more than 7 days before, on the deadline day, or after it', () => {
  assert.equal(dueReminder(deadline, cairo('02')), null);
  assert.equal(dueReminder(deadline, cairo('10')), null);
  assert.equal(dueReminder(deadline, cairo('11')), null);
});

test('open schedules are everything not Processed, grouped by advisor', () => {
  const students = [
    { _id: 's1', advisorId: 'a1' }, // no schedule yet
    { _id: 's2', advisorId: 'a1' }, // Draft
    { _id: 's3', advisorId: 'a2' }, // Ready for Student Review
    { _id: 's4', advisorId: 'a2' }, // Processed
    { _id: 's5', advisorId: null }, // no advisor, Draft
    { _id: 's6', advisorId: null }, // no advisor, Processed
  ];
  const schedules = [
    { studentId: 's2', status: 'Draft' }, { studentId: 's3', status: 'Ready for Student Review' },
    { studentId: 's4', status: 'Processed' }, { studentId: 's5', status: 'Draft' }, { studentId: 's6', status: 'Processed' },
  ];
  const { open, byAdvisor, unassigned } = summarizeOpenSchedules(students, schedules);
  assert.deepEqual(open.map((s) => s._id), ['s1', 's2', 's3', 's5']);
  assert.deepEqual([...byAdvisor].map(([advisor, list]) => [advisor, list.map((s) => s._id)]), [['a1', ['s1', 's2']], ['a2', ['s3']]]);
  assert.deepEqual(unassigned.map((s) => s._id), ['s5']);
});
