import { DataTable } from './data-table.jsx';
import { formatCount, formatCreditHours } from '../utils/format.js';

export const formatMajor = (major) => major ?? 'Undeclared';
export const formatMajorChange = ({ fromMajor, toMajor }) => (fromMajor ? `${fromMajor} to ${toMajor}` : `Declare ${toMajor}`);

const COLUMNS = [
  {
    key: 'code',
    label: 'Course',
    render: (course) => <><span className="course-code">{course.code}</span><span className="major-change-course-name">{course.name}</span></>,
  },
  { key: 'semester', label: 'Plan semester', render: (course) => course.semester ?? 'Not available' },
  { key: 'creditHours', label: 'Credit hours', render: (course) => formatCreditHours(course.creditHours) },
];

// Sprint 3: what a student keeps, loses and needs when moving to another major.
// Used by the student's request page and the Coordinator's decision page.
export function MajorComparison({ comparison }) {
  const { fromMajor, toMajor, kept, lost, added, dropped, keptHours, lostHours, remainingHours } = comparison;
  const target = formatMajor(toMajor);

  return (
    <div className="major-change-comparison">
      <dl className="metric-grid">
        <div><dt className="detail-label">Passed courses that still count</dt><dd className="detail-value">{formatCount(kept.length, 'course')}, {formatCreditHours(keptHours)}</dd></div>
        <div><dt className="detail-label">Passed courses that no longer count</dt><dd className="detail-value">{formatCount(lost.length, 'course')}, {formatCreditHours(lostHours)}</dd></div>
        <div><dt className="detail-label">Remaining in {formatMajor(fromMajor)}</dt><dd className="detail-value">{remainingHours.current == null ? 'Not available' : formatCreditHours(remainingHours.current)}</dd></div>
        <div><dt className="detail-label">Remaining in {target}</dt><dd className="detail-value">{formatCreditHours(remainingHours.target)}</dd></div>
      </dl>
      <h3>New courses needed in {target}</h3>
      <DataTable caption={`New courses needed in ${target}`} columns={COLUMNS} rows={added} emptyTitle="No new courses" emptyDescription={`Every ${target} course is already passed or in the current plan.`} />
      <h3>Passed courses that would no longer count</h3>
      <DataTable caption="Passed courses that would no longer count" columns={COLUMNS} rows={lost} emptyTitle="Nothing is lost" emptyDescription={`Every passed course is also in the ${target} plan.`} />
      {fromMajor && (
        <>
          <h3>{fromMajor} courses you would no longer need</h3>
          <DataTable caption={`${fromMajor} courses you would no longer need`} columns={COLUMNS} rows={dropped} emptyTitle="No courses dropped" emptyDescription={`Every remaining ${fromMajor} course is also in ${target}.`} />
        </>
      )}
      <h3>Passed courses that still count</h3>
      <DataTable caption="Passed courses that still count" columns={COLUMNS} rows={kept} emptyTitle="No passed courses yet" emptyDescription="Courses appear here once they are passed." />
    </div>
  );
}
