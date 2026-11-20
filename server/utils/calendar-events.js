import { createHash } from 'node:crypto';

// Req 116: events use the university timezone
export const CALENDAR_TIME_ZONE = 'Africa/Cairo';

const JS_WEEKDAY = { Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Saturday: 6 };
const cairoDay = new Intl.DateTimeFormat('en-CA', { timeZone: CALENDAR_TIME_ZONE });

// The Cairo calendar day ("YYYY-MM-DD") of a stored date
const toCairoDay = (date) => cairoDay.format(new Date(date));

// The first day on or after `fromDay` ("YYYY-MM-DD") that falls on `weekday` ("Sunday")
export function firstWeekday(fromDay, weekday) {
  const date = new Date(`${fromDay}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + ((JS_WEEKDAY[weekday] - date.getUTCDay() + 7) % 7));
  return date.toISOString().slice(0, 10);
}

// The same session always gets the same id, so a second sync updates the event instead of duplicating it.
// Google event ids allow only 0-9 and a-v, so a hex hash fits.
export const calendarEventId = (scheduleId, parts) =>
  createHash('sha256').update([String(scheduleId), ...parts].join('|')).digest('hex');

// Req 116: one weekly recurring event per session of the schedule, for the teaching period.
// `courses` is the `courses` list from buildScheduleView.
export function buildCalendarEvents({ scheduleId, term, courses }) {
  const firstDay = toCairoDay(term.teachingStart);
  const lastDay = toCairoDay(term.teachingEnd);
  // 23:59:59 UTC is after every class on the last day in Cairo (UTC+2/+3) and before the next morning
  const until = `${lastDay.replaceAll('-', '')}T235959Z`;

  return courses.flatMap((course) => course.groups.flatMap((group) => group.sessions.flatMap((session) => {
    const day = firstWeekday(firstDay, session.day);
    if (day > lastDay) return [];

    const details = [`${group.type} group ${group.groupNumber}`];
    if (group.instructors.length > 0) details.push(`Instructor: ${group.instructors.join(', ')}`);

    return [{
      id: calendarEventId(scheduleId, [course.code, group.type, group.groupNumber, session.day, session.startTime]),
      summary: `${course.code} ${course.name} (${group.type})`,
      location: session.room,
      description: details.join('\n'),
      start: { dateTime: `${day}T${session.startTime}:00`, timeZone: CALENDAR_TIME_ZONE },
      end: { dateTime: `${day}T${session.endTime}:00`, timeZone: CALENDAR_TIME_ZONE },
      recurrence: [`RRULE:FREQ=WEEKLY;UNTIL=${until}`],
      // Marks the events Diwan created, so a later sync can find and delete removed ones
      extendedProperties: { private: { diwanScheduleId: String(scheduleId) } },
    }];
  })));
}
