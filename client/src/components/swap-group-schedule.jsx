import { Badge } from './badge.jsx';
import { DataTable } from './data-table.jsx';
import { WeeklyGrid } from './weekly-grid.jsx';
import { formatGroupName } from '../utils/format.js';

export const swapGroupName = (group) => `${group.major} semester ${group.semester}, ${formatGroupName(group)}`;

const COURSE_COLUMNS = [
  { key: 'code', label: 'Course code', render: (course) => <span className="course-code">{course.code}</span> },
  { key: 'name', label: 'Course name' },
  { key: 'creditHours', label: 'Credit hours' },
  { key: 'groups', label: 'Groups', render: (course) => course.groups.map((group) => `${group.type} ${group.groupNumber}`).join(' · ') },
];

const classLines = (course) => (course?.groups ?? []).map((group) =>
  `${group.type} ${group.groupNumber}: ${group.sessions.map((s) => `${s.day} ${s.startTime}, ${s.room}`).join('; ')}`);

const CHANGE_COLUMNS = [
  { key: 'code', label: 'Course', render: (row) => <span className="course-code">{row.code}</span> },
  { key: 'now', label: 'Your classes now', render: (row) => row.now.map((line) => <div key={line}>{line}</div>) },
  { key: 'after', label: 'Your classes after the swap', render: (row) => row.after.map((line) => <div key={line}>{line}</div>) },
  { key: 'changed', label: 'Change', render: (row) => (row.changed ? <strong>Changes</strong> : <span className="muted">Same</span>) },
];

// Req 35-37: course by course, what moving from the current schedule into another group changes.
// Courses never change in a swap, only the lecture, tutorial and lab groups.
export function SwapChanges({ current, target, caption }) {
  const currentByCode = new Map(current.courses.map((course) => [course.code, course]));
  const rows = target.courses.map((course) => {
    const now = classLines(currentByCode.get(course.code));
    const after = classLines(course);
    return { code: course.code, now, after, changed: now.join('|') !== after.join('|') };
  });
  const changed = rows.filter((row) => row.changed).length;
  return (
    <>
      <p className="muted swap-requests-summary-line">
        {changed === 0 ? 'Nothing changes: the classes are the same.' : `${changed} of ${rows.length} courses change groups. Your courses and credit hours stay the same.`}
      </p>
      <DataTable columns={CHANGE_COLUMNS} rows={rows} rowKey="code" caption={caption} />
    </>
  );
}

// Req 34, 36: a group's complete weekly schedule and its courses, as two panels.
// actions: optional buttons shown in the calendar panel's header
export function SwapGroupSchedule({ group, title, actions }) {
  const boxes = group.calendar.map((entry) => ({
    key: `${entry.code}-${entry.type}-${entry.groupNumber}-${entry.day}-${entry.startTime}`,
    day: entry.day,
    startTime: entry.startTime,
    group: `${entry.type} ${entry.groupNumber}`,
    course: entry.code,
    room: entry.room,
    // grid-box-lecture / -tutorial / -lab colours come from schedule.css
    state: entry.type.toLowerCase(),
  }));

  return (
    <>
      <section className="panel" aria-labelledby="swap-calendar">
        <div className="panel-header">
          <div>
            <h2 id="swap-calendar">{title ?? `Weekly schedule of ${formatGroupName(group)}`}</h2>
            <p className="muted">
              {group.calendar.length} classes per week · {group.totalCreditHours} credit hours · Days off:{' '}
              {group.daysOff.length > 0 ? group.daysOff.map((day) => <Badge key={day}>{day}</Badge>) : 'none'}
            </p>
          </div>
          <div className="schedule-legend" aria-hidden="true">
            <span className="legend-lecture">Lecture</span>
            <span className="legend-tutorial">Tutorial</span>
            <span className="legend-lab">Lab</span>
          </div>
          {actions}
        </div>
        <WeeklyGrid boxes={boxes} caption={`Weekly schedule of ${swapGroupName(group)}`} />
      </section>
      <section className="panel" aria-labelledby="swap-courses">
        <div className="panel-header"><h2 id="swap-courses">Courses and groups</h2></div>
        <DataTable columns={COURSE_COLUMNS} rows={group.courses} rowKey="code" caption={`Courses of ${swapGroupName(group)}`} />
      </section>
    </>
  );
}
