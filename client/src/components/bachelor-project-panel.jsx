import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/auth-context.jsx';
import { saveStudentBachelorProject } from '../services/bachelor-project-service.js';
import { cairoTimestamp } from '../services/student-service.js';
import { ResourceState } from './resource-state.jsx';
import '../styles/bachelor-project.css';

const ELIGIBILITY_LISTS = {
  failedCourses: 'Failed courses',
  incompleteCourses: 'Incomplete courses',
  englishIncomplete: 'Incomplete English courses (including RPW)',
};

// Req 60: the bachelor project for one advising student, in three panels: eligibility, the term
// and selection, and the courses taken with it. The page loads the data and passes it in.
export default function BachelorProjectPanel({ studentId, resource, status, error, retry }) {
  const { user } = useAuth();
  const [savedData, setSavedData] = useState(null);
  const [termId, setTermId] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [success, setSuccess] = useState('');
  const pending = useRef(null);
  const data = savedData?.resource === resource ? savedData.data : resource;
  const terms = data?.terms ?? [];
  const term = terms.find((candidate) => candidate.id === termId)
    ?? terms.find((candidate) => candidate.selected) ?? terms.find((candidate) => candidate.canEdit) ?? terms[0];
  const canChange = term?.canEdit && (term.selected ? term.status === 'Draft'
    : data.eligibility.eligible && term.companions.issues.length === 0 && !term.selectionIssue);
  const readOnly = term && (!term.canEdit || (term.selected && term.status !== 'Draft'));
  const companionsBlock = term && !term.selected && term.companions.issues.length > 0;

  useEffect(() => () => pending.current?.abort(), []);

  async function save() {
    if (pending.current || !canChange) return;
    const controller = new AbortController();
    pending.current = controller;
    setSaving(true);
    setSaveError('');
    setSuccess('');
    setTermId(term.id);
    try {
      const updated = await saveStudentBachelorProject(user, studentId, {
        termId: term.id, selected: !term.selected, version: term.version,
      }, { signal: controller.signal });
      if (!controller.signal.aborted) {
        setSavedData({ resource, data: updated });
        setSuccess(`Bachelor project ${term.selected ? 'removed from' : 'added to'} ${term.season} ${term.academicYear}.`);
      }
    } catch (failure) {
      if (!controller.signal.aborted && failure.name !== 'AbortError') setSaveError(failure.message);
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null;
        setSaving(false);
      }
    }
  }

  return <section className="page-stack" aria-label="Bachelor project">
    <ResourceState status={status} error={error} onRetry={retry}>
      {data && <>
        <section className="panel" aria-labelledby="bachelor-eligibility-heading">
          <div className="panel-header"><h2 id="bachelor-eligibility-heading">Eligibility</h2></div>
          <h3 className={`bachelor-project-verdict ${data.eligibility.eligible ? 'is-eligible' : 'is-not-eligible'}`}>{data.eligibility.eligible ? 'Eligible for the bachelor project' : 'Not eligible for the bachelor project'}</h3>
          {data.eligibility.reasons.length > 0 && <ul className="bachelor-project-list">{data.eligibility.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
          {Object.entries(ELIGIBILITY_LISTS).map(([key, label]) => data.eligibility[key].length > 0 && <details className="bachelor-project-details" key={key}>
            <summary>{label} ({data.eligibility[key].length})</summary>
            <ul className="bachelor-project-list">{data.eligibility[key].map((course) => <li key={course.id}><span className="course-code">{course.code}</span> {course.name}</li>)}</ul>
          </details>)}
        </section>

        {terms.length === 0 ? (
          <section className="panel" aria-labelledby="bachelor-term-heading">
            <div className="panel-header"><h2 id="bachelor-term-heading">Term and selection</h2></div>
            <ResourceState status="success" empty emptyTitle="No bachelor-project terms available" emptyDescription="No Winter or Spring term is available for bachelor-project selection." />
          </section>
        ) : term && <>
          <section className="panel" aria-labelledby="bachelor-term-heading">
            <div className="panel-header"><div>
              <h2 id="bachelor-term-heading">Term and selection</h2>
              <p className="muted">A separate activity with no credit hours or timetable slots.</p>
            </div></div>
            <div className="bachelor-project-term">
              <label htmlFor="bachelor-project-term">Bachelor-project term</label>
              <select id="bachelor-project-term" value={term.id} disabled={saving} onChange={(event) => { setTermId(event.target.value); setSaveError(''); setSuccess(''); }}>
                {terms.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.season} {candidate.academicYear}{candidate.selected ? ' - Selected' : ''}</option>)}
              </select>
            </div>
            <dl className="detail-grid bachelor-project-facts">
              <div className="detail-item"><dt className="detail-label">Project selection</dt><dd className="detail-value">{term.selected ? 'Selected' : 'Not selected'}</dd></div>
              <div className="detail-item"><dt className="detail-label">Schedule status</dt><dd className="detail-value">{term.status ?? 'Not Started'}</dd></div>
              <div className="detail-item"><dt className="detail-label">Advising deadline</dt><dd className="detail-value">{cairoTimestamp(term.advisingDeadline)}</dd></div>
              {term.selected && term.selectedAt && <div className="detail-item"><dt className="detail-label">Selected at</dt><dd className="detail-value">{cairoTimestamp(term.selectedAt)}</dd></div>}
            </dl>
            {term.selectionIssue && <p className="notice notice-warning">{term.selectionIssue}</p>}
            {readOnly && <p className="notice">This term is read-only. Changes require an open advising period before student review.</p>}
            {companionsBlock && <p className="muted">Resolve the accompanying-course issues below before adding the bachelor project.</p>}
            {saveError && <div role="alert" className="bachelor-project-error"><p className="form-error">{saveError}</p><button type="button" className="button button-secondary" onClick={() => { setSaveError(''); retry(); }}>Reload bachelor project</button></div>}
            {success && <p className="form-success" role="status">{success}</p>}
            <div className="bachelor-project-actions"><button type="button" className={`button ${term.selected ? 'button-secondary' : 'button-primary'}`} disabled={saving || !canChange} aria-busy={saving} onClick={save}>{saving ? 'Saving...' : term.selected ? 'Remove bachelor project' : 'Add bachelor project'}</button></div>
          </section>

          <section className="panel" aria-labelledby="bachelor-companions-heading">
            <div className="panel-header"><div>
              <h2 id="bachelor-companions-heading">Accompanying courses</h2>
              <p className="muted">Up to four courses: at most two core and two humanities. Humanities include German courses, Seminar, Introduction to Management and Project Management.</p>
            </div></div>
            {term.companions.totalCount > 0 ? <>
              <dl className="metric-grid bachelor-project-counts">{Object.entries({ 'Core courses': term.companions.coreCount, 'Humanities courses': term.companions.humanitiesCount, 'Total courses': term.companions.totalCount, 'Accompanying credit hours': term.companions.creditHours }).map(([label, value]) => <div key={label}><dt className="detail-label">{label}</dt><dd className="detail-value">{value}</dd></div>)}</dl>
              <div className="table-scroll" role="region" aria-label="Accompanying courses" tabIndex={0}>
                <table><thead><tr><th>Code</th><th>Course</th><th>Category</th><th>Credit hours</th></tr></thead><tbody>{term.companions.courses.map((course) => <tr key={course.id}><td><span className="course-code">{course.code}</span></td><td>{course.name}</td><td>{course.category}</td><td>{course.creditHours ?? 'Unavailable'}</td></tr>)}</tbody></table>
              </div>
            </> : <p className="muted">No accompanying courses in this term.</p>}
            {term.companions.issues.length > 0 && <div className="notice notice-warning bachelor-project-issues"><h3>Accompanying-course issues</h3><ul>{term.companions.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul></div>}
            <p className="notice bachelor-project-settlement">All accompanying courses require extra-hours approval and successful payment or confirmed installment deferral. Selecting the bachelor project does not activate these courses.</p>
          </section>
        </>}
      </>}
    </ResourceState>
  </section>;
}
