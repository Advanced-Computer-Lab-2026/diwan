import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getStudentBachelorProject, saveStudentBachelorProject } from '../services/bachelor-project-service.js';
import { cairoTimestamp } from '../services/student-service.js';
import { ResourceState } from './resource-state.jsx';

export default function BachelorProjectPanel({ studentId, onSaved }) {
  const { user } = useAuth();
  const { data: resource, status, error, retry } = useResource(getStudentBachelorProject, [studentId]);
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
        onSaved?.();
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

  return <section className="panel bachelor-project-panel" aria-label="Bachelor project">
    <div className="panel-header"><div><h2>Bachelor project</h2><p className="muted">A separate activity with no credit hours or timetable slots.</p></div></div>
    <ResourceState status={status} error={error} onRetry={retry}>
      {data && <div className="page-stack">
        <div>
          <h3>{data.eligibility.eligible ? 'Eligible for the bachelor project' : 'Not eligible for the bachelor project'}</h3>
          {data.eligibility.reasons.length > 0 && <ul>{data.eligibility.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
          {Object.entries({ failedCourses: 'Failed courses', incompleteCourses: 'Incomplete courses', englishIncomplete: 'Incomplete English courses (including RPW)' }).map(([key, label]) => data.eligibility[key].length > 0 && <details key={key}>
            <summary>{label} ({data.eligibility[key].length})</summary>
            <ul>{data.eligibility[key].map((course) => <li key={course.id}>{course.code} - {course.name}</li>)}</ul>
          </details>)}
        </div>
        <ResourceState empty={terms.length === 0} emptyTitle="No bachelor-project terms available" emptyDescription="No Winter or Spring term is available for bachelor-project selection.">
          {term && <div className="page-stack">
            <div className="bachelor-project-term">
              <label htmlFor="bachelor-project-term">Bachelor-project term</label>
              <select id="bachelor-project-term" value={term.id} disabled={saving} onChange={(event) => { setTermId(event.target.value); setSaveError(''); setSuccess(''); }}>
                {terms.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.season} {candidate.academicYear}{candidate.selected ? ' - Selected' : ''}</option>)}
              </select>
            </div>
            <dl className="detail-grid">
              <div className="detail-item"><dt className="detail-label">Project selection</dt><dd className="detail-value">{term.selected ? 'Selected' : 'Not selected'}</dd></div>
              <div className="detail-item"><dt className="detail-label">Schedule status</dt><dd className="detail-value">{term.status ?? 'Not Started'}</dd></div>
              <div className="detail-item"><dt className="detail-label">Advising deadline</dt><dd className="detail-value">{cairoTimestamp(term.advisingDeadline)}</dd></div>
            </dl>
            {term.selected && term.selectedAt && <p className="muted">Selected at: {cairoTimestamp(term.selectedAt)}</p>}
            {term.selectionIssue && <p className="notice notice-warning">{term.selectionIssue}</p>}
            <div>
              <h3>Accompanying courses</h3>
              <p className="muted">Up to four courses: at most two core and two humanities. Humanities include German courses, Seminar, Introduction to Management and Project Management.</p>
              {term.companions.totalCount > 0 ? <>
                <dl className="detail-grid student-details">{Object.entries({ 'Core courses': term.companions.coreCount, 'Humanities courses': term.companions.humanitiesCount, 'Total courses': term.companions.totalCount, 'Accompanying credit hours': term.companions.creditHours }).map(([label, value]) => <div className="detail-item" key={label}><dt className="detail-label">{label}</dt><dd className="detail-value">{value}</dd></div>)}</dl>
                <div className="table-scroll" role="region" aria-label="Accompanying courses" tabIndex={0}>
                  <table><thead><tr><th>Code</th><th>Course</th><th>Category</th><th>Credit hours</th></tr></thead><tbody>{term.companions.courses.map((course) => <tr key={course.id}><td>{course.code}</td><td>{course.name}</td><td>{course.category}</td><td>{course.creditHours ?? 'Unavailable'}</td></tr>)}</tbody></table>
                </div>
              </> : <p className="muted">No accompanying courses in this term.</p>}
            </div>
            <p className="notice">All accompanying courses require extra-hours approval and successful payment or confirmed installment deferral. Selecting the bachelor project does not activate these courses.</p>
            {term.companions.issues.length > 0 && <div className="notice notice-warning"><h3>Accompanying-course issues</h3><ul>{term.companions.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul></div>}
            {(!term.canEdit || (term.selected && term.status !== 'Draft')) && <p className="notice">This term is read-only. Changes require an open advising period before student review.</p>}
            {saveError && <div role="alert"><p className="form-error">{saveError}</p><button type="button" className="button button-secondary" onClick={() => { setSaveError(''); retry(); }}>Reload bachelor project</button></div>}
            {success && <p className="form-success" role="status">{success}</p>}
            <div><button type="button" className={`button ${term.selected ? 'button-secondary' : 'button-primary'}`} disabled={saving || !canChange} aria-busy={saving} onClick={save}>{saving ? 'Saving...' : term.selected ? 'Remove bachelor project' : 'Add bachelor project'}</button></div>
          </div>}
        </ResourceState>
      </div>}
    </ResourceState>
  </section>;
}
