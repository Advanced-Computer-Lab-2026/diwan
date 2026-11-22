import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCalendarEvents, calendarEventId, firstWeekday } from './calendar-events.js';

// Teaching runs from Saturday 7 February to Thursday 28 May 2026, Cairo time
const term = {
  teachingStart: new Date('2026-02-06T22:00:00Z'),
  teachingEnd: new Date('2026-05-27T21:00:00Z'),
};

const courses = [
  {
    code: 'CSEN 701',
    name: 'Embedded Systems',
    groups: [
      {
        type: 'Lecture',
        groupNumber: 1,
        instructors: ['Dr. Sara Ali'],
        sessions: [{ day: 'Sunday', startTime: '08:15', endTime: '09:45', room: 'H13' }],
      },
      {
        type: 'Tutorial',
        groupNumber: 4,
        instructors: [],
        sessions: [{ day: 'Thursday', startTime: '10:00', endTime: '11:30', room: 'C7.203' }],
      },
    ],
  },
];

test('firstWeekday finds the first matching day on or after the start', () => {
  assert.equal(firstWeekday('2026-02-07', 'Saturday'), '2026-02-07');
  assert.equal(firstWeekday('2026-02-07', 'Sunday'), '2026-02-08');
  assert.equal(firstWeekday('2026-02-07', 'Thursday'), '2026-02-12');
});

test('each session becomes a weekly event in Cairo time for the teaching period', () => {
  const [lecture, tutorial] = buildCalendarEvents({ scheduleId: 'abc123', term, courses });

  assert.equal(lecture.summary, 'CSEN 701 Embedded Systems (Lecture)');
  assert.equal(lecture.location, 'H13');
  assert.equal(lecture.description, 'Lecture group 1\nInstructor: Dr. Sara Ali');
  assert.deepEqual(lecture.start, { dateTime: '2026-02-08T08:15:00', timeZone: 'Africa/Cairo' });
  assert.deepEqual(lecture.end, { dateTime: '2026-02-08T09:45:00', timeZone: 'Africa/Cairo' });
  assert.deepEqual(lecture.recurrence, ['RRULE:FREQ=WEEKLY;UNTIL=20260528T235959Z']);
  assert.deepEqual(lecture.extendedProperties, { private: { diwanScheduleId: 'abc123' } });

  // No instructor assigned: the line is left out
  assert.equal(tutorial.description, 'Tutorial group 4');
  assert.equal(tutorial.start.dateTime, '2026-02-12T10:00:00');
});

test('a session whose weekday never falls in the teaching period is skipped', () => {
  const shortTerm = { teachingStart: term.teachingStart, teachingEnd: new Date('2026-02-08T22:00:00Z') };
  const events = buildCalendarEvents({ scheduleId: 'abc123', term: shortTerm, courses });
  assert.deepEqual(events.map((event) => event.summary), ['CSEN 701 Embedded Systems (Lecture)']);
});

test('event ids are stable, unique per session and valid for Google', () => {
  const first = buildCalendarEvents({ scheduleId: 'abc123', term, courses });
  const again = buildCalendarEvents({ scheduleId: 'abc123', term, courses });
  assert.deepEqual(first.map((event) => event.id), again.map((event) => event.id));
  assert.notEqual(first[0].id, first[1].id);
  assert.notEqual(calendarEventId('abc123', ['x']), calendarEventId('other', ['x']));
  first.forEach((event) => assert.match(event.id, /^[0-9a-v]{5,1024}$/));
});
