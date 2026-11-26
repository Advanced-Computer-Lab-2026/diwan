import { Check } from 'lucide-react';
import { GUC_SLOTS } from '../config/guc-slots.js';

// Weekly timetable: days down the side, periods across the top, one box per session.
// Used by the schedule templates page (req 28) and later by req 34.

export const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

// The standard GUC slots, shared with every slot picker (config/guc-slots.js)
const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th'];
export const PERIODS = GUC_SLOTS.map((slot, index) => ({ number: slot.number, label: ORDINALS[index], start: slot.startTime, end: slot.endTime }));

// Which period a session starting at this time falls in
// (a custom time between or before slots goes in the next slot, so nothing lands in the wrong column)
export const periodOf = (time) => PERIODS.find((period) => time < period.end) ?? PERIODS.at(-1);

// boxes: [{ key, day, startTime, group, course, room, state, onClick }]
// state: 'available' | 'selected' | 'clash' | 'disabled' (or leave it out for a plain box)
export function WeeklyGrid({ boxes, caption }) {
  return (
    <div className="table-scroll" role="region" aria-label={caption} tabIndex={0}>
      <table className="weekly-grid">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            {PERIODS.map((period) => (
              <th key={period.number} scope="col">
                {period.label}
                <span className="grid-period-time">{period.start}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {DAYS.map((day) => (
            <tr key={day}>
              <th scope="row">{day}</th>
              {PERIODS.map((period) => {
                const here = boxes.filter((box) => box.day === day && periodOf(box.startTime) === period);
                return (
                  <td key={period.number}>
                    {here.length === 0
                      ? <span className="grid-free">Free</span>
                      : here.map((box) => <GridBox key={box.key} box={box} />)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function GridBox({ box }) {
  const className = `grid-box grid-box-${box.state ?? 'plain'}`;
  const content = (
    <>
      <span className="grid-box-group">{box.group}{box.assigned && <Check size={14} aria-hidden="true" />}</span>
      <span className="course-code">{box.course}</span>
      <span className="grid-box-room">{box.room}</span>
      {box.time && <span className="grid-box-room">{box.time}</span>}    </>
  );

  // Clickable boxes are real buttons, so they also work with the keyboard
  if (!box.onClick) return <div className={className}>{content}</div>;
  return (
    <button
      type="button"
      className={className}
      onClick={box.onClick}
      disabled={box.state === 'disabled'}
      aria-label={`${box.group} ${box.course} ${box.room}`}
      aria-pressed={box.inspected === undefined ? box.state === 'selected' || box.state === 'clash' : undefined}
      aria-expanded={box.inspected}
      aria-controls={box.inspectorId}
      aria-description={box.assigned === undefined ? undefined : box.assigned ? 'Assigned' : 'Not assigned'}
    >
      {content}
    </button>
  );
}