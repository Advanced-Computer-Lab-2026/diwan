import { useState } from 'react';
import { Badge } from '../components/badge.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { WeeklyGrid } from '../components/weekly-grid.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getEligibleSwapGroups } from '../services/swap-service.js';
import { formatGroupName } from '../utils/format.js';
import '../styles/schedule.css';

const groupName = (group) => `${group.major} semester ${group.semester}, ${formatGroupName(group)}`;

const COURSE_COLUMNS = [
  { key: 'code', label: 'Course code', render: (course) => <span className="course-code">{course.code}</span> },
  { key: 'name', label: 'Course name' },
  { key: 'creditHours', label: 'Credit hours' },
  { key: 'groups', label: 'Groups', render: (course) => course.groups.map((group) => `${group.type} ${group.groupNumber}`).join(' · ') },
];

// /swaps (req 34): the groups (Group 1 · Tutorial 8) a normal student can swap into, each with its full weekly schedule
export default function SwapGroupsPage() {
  const { data, status, error, retry } = useResource(getEligibleSwapGroups);

  // 404 = no current term or not in a group yet: show the server's message, not an error
  const body = status === 'error' && error.status === 404
    ? <ResourceState status="success" empty emptyTitle="No group yet" emptyDescription={error.message} />
    : (
      <ResourceState status={status} error={error} onRetry={retry}>
        {status === 'success' && data && <EligibleGroups data={data} />}
      </ResourceState>
    );

  return (
    <section className="page-stack schedule-page" aria-label="Schedule swaps">
      <PageHeading
        eyebrow="Scheduling"
        title="Schedule swaps"
        description="The groups you can swap into: same term and exactly the same courses as yours."
        backTo="/"
        backLabel="Back to overview"
      />
      {body}
    </section>
  );
}

function EligibleGroups({ data }) {
  const [choice, setChoice] = useState(null);
  const group = data.groups.find((g) => g.id === choice) ?? data.groups[0];

  return (
    <>
      <section className="panel" aria-labelledby="swap-current">
        <p className="eyebrow">{data.term.season} {data.term.academicYear}</p>
        <h2 id="swap-current">Your group: {groupName(data.currentGroup)}</h2>
        <p className="muted">
          {data.groups.length === 0
            ? 'No other published group this term has exactly the same courses as yours.'
            : `${data.groups.length} ${data.groups.length === 1 ? 'group has' : 'groups have'} exactly the same courses as yours.`}
        </p>
        {group && (
          <div className="filter-bar">
            <div className="filter-select">
              <label htmlFor="swap-group">Eligible group</label>
              <select id="swap-group" value={group.id} onChange={(event) => setChoice(event.target.value)}>
                {data.groups.map((g) => <option key={g.id} value={g.id}>{groupName(g)}</option>)}
              </select>
            </div>
          </div>
        )}
      </section>
      {group && <GroupSchedule group={group} />}
    </>
  );
}

function GroupSchedule({ group }) {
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
            <h2 id="swap-calendar">Weekly schedule of {formatGroupName(group)}</h2>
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
        </div>
        <WeeklyGrid boxes={boxes} caption={`Weekly schedule of ${groupName(group)}`} />
      </section>
      <section className="panel" aria-labelledby="swap-courses">
        <div className="panel-header"><h2 id="swap-courses">Courses and groups</h2></div>
        <DataTable columns={COURSE_COLUMNS} rows={group.courses} rowKey="code" caption={`Courses of ${groupName(group)}`} />
      </section>
    </>
  );
}
