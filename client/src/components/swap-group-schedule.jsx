import { useId, useState } from 'react';
import { Badge } from './badge.jsx';
import { DataTable } from './data-table.jsx';
import { WeeklyGrid } from './weekly-grid.jsx';
import { formatGroupName } from '../utils/format.js';

export const swapGroupName = (group) => `${group.major} semester ${group.semester}, ${formatGroupName(group)}`;

// Req 35-37: what moving into another group changes, on one weekly grid.
// A class in both schedules stays; one only in yours is left; one only in theirs is joined.
// Courses never change in a swap, only the lecture, tutorial and lab groups.
const entryKey = (entry) => `${entry.code}-${entry.type}-${entry.groupNumber}-${entry.day}-${entry.startTime}`;
const CHANGE_LABELS = { leave: 'Leave', join: 'Join' };
const groupLabel = (course) => course.groups.map((group) => `${group.type} ${group.groupNumber}`).join(' · ');

const DELTA_COLUMNS = [
  { key: 'code', label: 'Course', render: (row) => <span className="course-code">{row.code}</span> },
  { key: 'name', label: 'Name' },
  { key: 'now', label: 'Now' },
  { key: 'after', label: 'After' },
];

// Rows where lecture, tutorial or lab group numbers differ between the two schedules
export function courseGroupDeltas(current, target) {
  const afterByCode = new Map(target.courses.map((course) => [course.code, course]));
  return current.courses.flatMap((course) => {
    const after = afterByCode.get(course.code);
    if (!after) return [];
    const now = groupLabel(course);
    const next = groupLabel(after);
    if (now === next) return [];
    return [{ code: course.code, name: course.name, now, after: next }];
  });
}

export function SwapChanges({ current, target, caption }) {
  const [changesOnly, setChangesOnly] = useState(false);
  const filterId = useId();
  const nowKeys = new Set(current.calendar.map(entryKey));
  const afterKeys = new Set(target.calendar.map(entryKey));
  const box = (entry, state) => {
    const group = `${entry.type} ${entry.groupNumber}`;
    return {
      key: `${state}-${entryKey(entry)}`,
      day: entry.day,
      startTime: entry.startTime,
      // The words, not only the colour, say what happens to the class
      group: CHANGE_LABELS[state] ? `${CHANGE_LABELS[state]} · ${group}` : group,
      course: entry.code,
      room: entry.room,
      state, // grid-box-stay / -leave / -join, styled in swap-requests.css
    };
  };
  const boxes = [
    ...current.calendar.map((entry) => box(entry, afterKeys.has(entryKey(entry)) ? 'stay' : 'leave')),
    ...target.calendar.filter((entry) => !nowKeys.has(entryKey(entry))).map((entry) => box(entry, 'join')),
  ];
  const deltas = courseGroupDeltas(current, target);
  const changed = deltas.length;
  const visibleBoxes = changesOnly ? boxes.filter((item) => item.state !== 'stay') : boxes;

  return (
    <div className="swap-changes">
      <div className="swap-changes-header">
        <p className="muted">
          {changed === 0
            ? 'Nothing changes: the classes are the same.'
            : `${changed} of ${target.courses.length} courses change groups. Your courses and credit hours stay the same.`}
        </p>
        <div className="swap-changes-toolbar">
          {changed > 0 && (
            <label className="swap-changes-filter" htmlFor={filterId}>
              <input id={filterId} type="checkbox" checked={changesOnly} onChange={(event) => setChangesOnly(event.target.checked)} />
              Show changes only
            </label>
          )}
          <div className="schedule-legend swap-changes-legend" aria-hidden="true">
            <span className="legend-stay">Stays</span>
            <span className="legend-leave">You leave</span>
            <span className="legend-join">You join</span>
          </div>
        </div>
      </div>
      <WeeklyGrid boxes={visibleBoxes} caption={caption} />
      {deltas.length > 0 && (
        <div className="swap-changes-delta">
          <h3 className="swap-requests-legend">Groups that change</h3>
          <DataTable
            caption={`${caption}: groups that change`}
            columns={DELTA_COLUMNS}
            rows={deltas}
            rowKey="code"
            emptyTitle="No group changes"
            emptyDescription="Every course keeps the same lecture, tutorial and lab groups."
          />
        </div>
      )}
    </div>
  );
}

// Req 34, 36: a group's complete weekly schedule (courses are identical in a swap, so no courses table).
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
    <section className="panel" aria-labelledby="swap-calendar">
      <div className="panel-header">
        <div>
          <h2 id="swap-calendar">{title ?? `Weekly schedule of ${formatGroupName(group)}`}</h2>
          <p className="muted">
            Full timetable after the swap · {group.calendar.length} classes per week · {group.totalCreditHours} credit hours · Days off:{' '}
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
  );
}
