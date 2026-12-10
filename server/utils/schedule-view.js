import { canDownloadSchedule } from './schedule-visibility.js';
import { groupStaff } from './group-staff.js';

// GUC week: Saturday to Thursday. A day with no session is a day off (req 31).
export const WEEK_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const SLOT_TYPE_ORDER = ['Lecture', 'Tutorial', 'Lab'];

// The term running at `now`; otherwise the next one to start, because schedules are made and
// reviewed before teaching starts; otherwise the most recently started one; otherwise null.
export function pickCurrentTerm(terms, now = new Date()) {
  const byStart = [...terms].sort((a, b) => new Date(a.termStart) - new Date(b.termStart));
  const started = byStart.filter((term) => new Date(term.termStart) <= now);
  const running = started.filter((term) => now <= new Date(term.termEnd)).at(-1);
  const upcoming = byStart.find((term) => new Date(term.termStart) > now);
  return running ?? upcoming ?? started.at(-1) ?? null;
}

const byDayThenTime = (a, b) =>
  WEEK_DAYS.indexOf(a.day) - WEEK_DAYS.indexOf(b.day) || a.startTime.localeCompare(b.startTime);

// Turns a schedule's populated slots (slot -> offeringId -> courseId / instructorIds) into what the
// schedule pages need: the weekly calendar (req 31), registered courses with credit hours (req 32)
// and each course's lecture, tutorial and lab details (req 33).
export function buildScheduleView({ student, term, schedule, slots }) {
  const coursesById = new Map();
  const calendar = [];

  for (const slot of slots) {
    const course = slot.offeringId.courseId;
    const key = String(course._id);
    if (!coursesById.has(key)) {
      coursesById.set(key, { code: course.code, name: course.name, creditHours: course.creditHours, groups: [] });
    }

    const sessions = [...slot.sessions].sort(byDayThenTime);
    coursesById.get(key).groups.push({
      slotId: String(slot._id),
      type: slot.type,
      groupNumber: slot.groupNumber,
      lectureGroup: slot.lectureGroup ?? null,
      instructors: (slot.offeringId.instructorIds ?? []).map((instructor) => instructor.fullName),
      // Sprint 3: the group's lecturer or TA with email and office
      staff: groupStaff(slot, slot.offeringId.instructorIds),
      sessions: sessions.map(({ day, startTime, endTime, room }) => ({ day, startTime, endTime, room })),
    });

    for (const session of sessions) {
      calendar.push({
        day: session.day,
        startTime: session.startTime,
        endTime: session.endTime,
        room: session.room,
        type: slot.type,
        groupNumber: slot.groupNumber,
        code: course.code,
        name: course.name,
      });
    }
  }

  const courses = [...coursesById.values()].sort((a, b) => a.code.localeCompare(b.code));
  courses.forEach((course) =>
    course.groups.sort((a, b) => SLOT_TYPE_ORDER.indexOf(a.type) - SLOT_TYPE_ORDER.indexOf(b.type) || a.groupNumber - b.groupNumber)
  );
  calendar.sort(byDayThenTime);
  const busyDays = new Set(calendar.map((entry) => entry.day));

  return {
    student: {
      studentId: student.studentId,
      fullName: student.fullName,
      studentType: student.studentType,
      major: student.major,
      currentSemester: student.currentSemester,
    },
    term: { id: String(term._id), season: term.season, academicYear: term.academicYear },
    status: schedule.status,
    bachelorProject: schedule.bachelorProject ? { season: term.season, academicYear: term.academicYear } : null,
    canDownload: canDownloadSchedule(schedule),
    courses,
    // Each course counts once, however many lecture, tutorial and lab groups it has
    totalCreditHours: courses.reduce((total, course) => total + course.creditHours, 0),
    calendar,
    daysOff: WEEK_DAYS.filter((day) => !busyDays.has(day)),
  };
}
