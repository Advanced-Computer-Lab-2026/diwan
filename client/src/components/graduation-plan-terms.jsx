import { DataTable } from './data-table.jsx';
import { formatCreditHours } from '../utils/format.js';

const COLUMNS = [
  { key: 'course', label: 'Course', render: (row) => <><span className="course-code">{row.course.code}</span><div className="muted">{row.course.name}</div></> },
  { key: 'creditHours', label: 'Credit hours', render: (row) => formatCreditHours(row.course.creditHours) },
];

// Req 110, 114: a plan's courses grouped by term, in term order
export function GraduationPlanTerms({ plan }) {
  const terms = new Map();
  for (const entry of plan.entries) {
    const group = terms.get(entry.term.id) ?? { term: entry.term, rows: [] };
    group.rows.push({ id: entry.course.id, course: entry.course });
    terms.set(entry.term.id, group);
  }
  const groups = [...terms.values()].sort((left, right) => new Date(left.term.termStart) - new Date(right.term.termStart));
  if (groups.length === 0) return <p className="muted">No courses are assigned yet.</p>;
  return groups.map(({ term, rows }) => {
    const name = `${term.season} ${term.academicYear}`;
    const hours = rows.reduce((sum, { course }) => sum + course.creditHours, 0);
    return (
      <div className="graduation-plan-term" key={term.id}>
        <h3>{name} <span className="muted">({formatCreditHours(hours)})</span></h3>
        <DataTable caption={`Courses in ${name}`} columns={COLUMNS} rows={rows} />
      </div>
    );
  });
}
