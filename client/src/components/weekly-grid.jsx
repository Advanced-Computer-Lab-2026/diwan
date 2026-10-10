// Weekly timetable: days down the side, periods across the top, one box per session.
// Used by the schedule templates page (req 28) and later by req 34.

export const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

export const PERIODS = [
  { number: 1, label: '1st', start: '08:15', end: '09:45' },
  { number: 2, label: '2nd', start: '10:00', end: '11:30' },
  { number: 3, label: '3rd', start: '11:45', end: '13:15' },
  { number: 4, label: '4th', start: '13:45', end: '15:15' },
  { number: 5, label: '5th', start: '15:45', end: '17:15' },
];

// Which period a session starting at this time falls in
const periodOf = (time) => PERIODS.find((period) => period.start <= time && time < period.end) ?? PERIODS.at(-1);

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
      <span className="grid-box-group">{box.group}</span>
      <span className="course-code">{box.course}</span>
      <span className="grid-box-room">{box.room}</span>
    </>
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
      aria-pressed={box.state === 'selected' || box.state === 'clash'}
    >
      {content}
    </button>
  );
}