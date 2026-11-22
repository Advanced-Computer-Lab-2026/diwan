import { useState } from 'react';
import { Save } from 'lucide-react';
import { DataTable } from './data-table.jsx';
import { ResourceState } from './resource-state.jsx';
import { StatusBadge } from './status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getSemesterGpas, recordSemesterGpa } from '../services/semester-gpa-service.js';
import { formatDate } from '../utils/format.js';
import '../styles/semester-gpa.css';

const SEASONS = ['Winter', 'Spring', 'Summer'];
const EMPTY_FORM = { academicYear: '', season: 'Winter', gpa: '' };

const COLUMNS = [
  { key: 'semester', label: 'Semester', render: (row) => `${row.season} ${row.academicYear}` },
  { key: 'gpa', label: 'Cumulative GPA', render: (row) => row.gpa.toFixed(2) },
  { key: 'standing', label: 'Standing', render: (row) => <StatusBadge status={row.standing} /> },
  {
    key: 'warning',
    label: 'Probation warning',
    render: (row) => (row.probationWarningSentAt
      ? <>Sent <time dateTime={row.probationWarningSentAt}>{formatDate(row.probationWarningSentAt)}</time></>
      : 'Not sent'),
  },
];

// Req 118: on the student details page, an Administrator records each semester's cumulative GPA.
// onSaved receives the server's result, including the student's new academic standing
export default function SemesterGpaPanel({ studentId, onSaved }) {
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(getSemesterGpas, [studentId]);
  const [values, setValues] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [failure, setFailure] = useState(null);

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setMessage(null);
    setFailure(null);
    try {
      const result = await recordSemesterGpa(user, studentId, {
        academicYear: values.academicYear.trim(),
        season: values.season,
        ...(values.gpa !== '' && { gpa: Number(values.gpa) }),
      });
      const { season, academicYear, gpa } = result.semesterGpa;
      const warning = result.warningSent
        ? ` ${result.student.fullName} was emailed a warning for a second consecutive probation semester.`
        : result.warningFailed
          ? ` The probation warning email to ${result.student.fullName} could not be sent. Save this semester again to retry.`
          : '';
      setMessage(`${season} ${academicYear} was saved with a cumulative GPA of ${gpa.toFixed(2)}.${warning}`);
      setValues(EMPTY_FORM);
      onSaved?.(result);
      retry();
    } catch (cause) {
      setFailure(cause);
    } finally {
      setSaving(false);
    }
  }

  const change = (event) => setValues((current) => ({ ...current, [event.target.name]: event.target.value }));

  if (status !== 'success') return <ResourceState status={status} error={error} onRetry={retry} />;

  return (
    <section className="panel" aria-labelledby="semester-gpa-heading">
      <div className="panel-header">
        <div>
          <h2 id="semester-gpa-heading">Semester GPAs</h2>
          <p className="muted">Record the cumulative GPA at the end of each semester. A second probation semester in a row emails an advising student a warning, once.</p>
        </div>
      </div>
      {message && <div className="notice semester-gpa-message" role="status">{message}</div>}
      <DataTable
        columns={COLUMNS}
        rows={data.items}
        caption="Semester GPAs"
        emptyTitle="No semester GPAs yet"
        emptyDescription="Semesters appear here once their GPA is recorded."
      />
      <form className="semester-gpa-form" onSubmit={submit} noValidate>
        <h3>Record a semester GPA</h3>
        {failure && (
          <div className="form-error" role="alert">
            {failure.message}
            {failure.errors?.length > 0 && <ul>{failure.errors.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
          </div>
        )}
        <div className="semester-gpa-fields">
          <div>
            <label htmlFor="semester-gpa-year">Academic year</label>
            <input id="semester-gpa-year" name="academicYear" value={values.academicYear} onChange={change} placeholder="2026/2027" autoComplete="off" disabled={saving} />
          </div>
          <div>
            <label htmlFor="semester-gpa-season">Semester</label>
            <select id="semester-gpa-season" name="season" value={values.season} onChange={change} disabled={saving}>
              {SEASONS.map((season) => <option key={season}>{season}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="semester-gpa-value">Cumulative GPA</label>
            <input id="semester-gpa-value" name="gpa" type="number" inputMode="decimal" step="0.01" min="0.7" max="5" value={values.gpa} onChange={change} placeholder="3.70" disabled={saving} />
          </div>
          <button type="submit" className="button button-primary" disabled={saving}>
            <Save size={16} aria-hidden="true" />{saving ? 'Saving...' : 'Save semester GPA'}
          </button>
        </div>
      </form>
    </section>
  );
}
