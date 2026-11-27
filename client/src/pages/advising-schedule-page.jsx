import { useState } from 'react';
import { ArrowRight, Plus, Save } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { useBackLink, useLinkFromHere } from '../hooks/use-back-link.js';
import { ResourceState } from '../components/resource-state.jsx';
import ScheduleLifecyclePanel from '../components/schedule-lifecycle-panel.jsx';
import SchedulingPreferencesPanel from '../components/scheduling-preferences-panel.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { createAdvisingSchedule, getAdvisingSchedule, updateMandatoryCourses } from '../services/advising-schedule-service.js';
import { safeResultsUrl, withResultsUrl } from '../services/student-service.js';
import { formatCreditHours, formatDate } from '../utils/format.js';
import '../styles/advising-schedule.css';

const REASON_LABELS = { failed: 'Failed', unattended: 'Unattended' };

// A step number before a panel title; aria-hidden keeps the heading's name unchanged
const StepNumber = ({ n }) => <span className="schedule-step-number" aria-hidden="true">{n}</span>;

// /students/:studentId/advising-schedule (req 62-63, 79-82). The page is laid out in the order
// the work is done: create the draft, choose mandatory courses, add other courses and their
// groups (on the eligible-courses pages), then validate, mark ready and process.
export default function AdvisingSchedulePage() {
  const { studentId } = useParams();
  const [params] = useSearchParams();
  const fromHere = useLinkFromHere();
  const back = useBackLink(withResultsUrl(`/students/${encodeURIComponent(studentId)}`, params.get('returnTo')), 'Back to student details');
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(getAdvisingSchedule, [studentId]);
  const [selection, setSelection] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [failure, setFailure] = useState(null);

  const draft = data?.advisingSchedule;
  const mandatoryCourses = draft?.mandatoryCourses ?? [];
  const savedIds = mandatoryCourses.filter(({ isSelected }) => isSelected).map(({ course }) => course.id);
  const selectedIds = selection ?? savedIds;
  const isDraft = draft?.schedule?.status === 'Draft';
  const canEdit = isDraft && Boolean(draft.term);
  const canCreate = Boolean(draft?.term) && !draft?.schedule;
  const mandatoryHours = mandatoryCourses
    .filter(({ course }) => selectedIds.includes(course.id))
    .reduce((total, { course }) => total + course.creditHours, 0);
  const savedHours = mandatoryCourses
    .filter(({ isSelected }) => isSelected)
    .reduce((total, { course }) => total + course.creditHours, 0);
  const selectedHours = (draft?.creditHours.selected ?? 0) - savedHours + mandatoryHours;
  const allowedHours = draft?.creditHours.allowed;
  const notOffered = mandatoryCourses.filter(({ isOffered }) => !isOffered);
  const coursesLink = draft?.term && fromHere(`/eligible-courses/${encodeURIComponent(studentId)}?${new URLSearchParams({
    termId: draft.term.id, returnTo: safeResultsUrl(params.get('returnTo')),
  })}`);

  function toggle(courseId) {
    setMessage(null);
    setSelection(selectedIds.includes(courseId) ? selectedIds.filter((id) => id !== courseId) : [...selectedIds, courseId]);
  }

  async function run(action, success) {
    if (saving) return;
    setSaving(true);
    setMessage(null);
    setFailure(null);
    try {
      await action();
      setSelection(null);
      setMessage(success);
      retry();
    } catch (problem) {
      setFailure(problem.message);
    } finally {
      setSaving(false);
    }
  }

  const createButton = canCreate && (
    <button type="button" className="button button-primary" disabled={saving} onClick={() => run(() => createAdvisingSchedule(user, studentId), 'The draft schedule was created. Select the mandatory courses next.')}>
      <Plus size={16} aria-hidden="true" />{saving ? 'Creating...' : 'Create draft schedule'}
    </button>
  );

  const columns = [
    {
      key: 'include',
      label: 'Include',
      render: ({ course, isOffered }) => (
        <input
          type="checkbox"
          aria-label={`Include ${course.code}`}
          checked={selectedIds.includes(course.id)}
          disabled={!canEdit || !isOffered || saving}
          onChange={() => toggle(course.id)}
        />
      ),
    },
    { key: 'code', label: 'Code', render: ({ course }) => <span className="course-code">{course.code}</span> },
    { key: 'name', label: 'Course', render: ({ course }) => course.name },
    { key: 'hours', label: 'Credit hours', render: ({ course }) => formatCreditHours(course.creditHours) },
    { key: 'reason', label: 'Reason', render: ({ reason }) => REASON_LABELS[reason] ?? reason },
    { key: 'offered', label: 'This term', render: ({ isOffered }) => (isOffered ? 'Offered' : <span className="advising-schedule-not-offered">Not offered</span>) },
  ];

  return (
    <section className="page-stack" aria-label="Draft schedule">
      <PageHeading
        eyebrow="Advising system"
        title={draft ? `Draft schedule for ${draft.student.fullName}` : 'Draft schedule'}
        description="Build the student's schedule for the advising term step by step: mandatory courses first (they use the allowed credit hours), then other courses and their groups, then validate and process."
        {...back}
        actions={draft?.term && user.role === 'advisor' && (
          <Link className="button button-secondary" to={fromHere(`/students/${encodeURIComponent(studentId)}/extra-hours-requests/new`)}>Request extra hours</Link>
        )}
      />
      {message && <div className="notice" role="status">{message}</div>}
      {failure && <div className="form-error" role="alert">{failure}</div>}
      <ResourceState status={status} error={error} onRetry={retry}>
        {draft && (
          <>
            <section className="panel advising-schedule-summary">
              <div className="panel-header"><h2>Schedule</h2><StatusBadge status={draft.schedule?.status ?? 'Not Started'} /></div>
              {!draft.term && <p className="muted">The advising period is closed, so a draft schedule cannot be created or changed.</p>}
              <dl className="metric-grid">
                <div><dt className="detail-label">Term</dt><dd className="detail-value">{draft.term ? `${draft.term.season} ${draft.term.academicYear}` : 'Not available'}</dd></div>
                <div><dt className="detail-label">Advising deadline</dt><dd className="detail-value">{draft.term ? <time dateTime={draft.term.advisingDeadline}>{formatDate(draft.term.advisingDeadline)}</time> : 'Not available'}</dd></div>
                <div><dt className="detail-label">Selected hours</dt><dd className="detail-value">{formatCreditHours(selectedHours)}</dd></div>
                <div><dt className="detail-label">Allowed hours</dt><dd className="detail-value">{allowedHours == null ? 'Not available' : formatCreditHours(allowedHours)}</dd></div>
              </dl>
              {canCreate && (
                <div className="advising-schedule-start">
                  <p>There is no draft for this term yet. Create it to start choosing courses.</p>
                  {createButton}
                </div>
              )}
            </section>

            <section className="panel">
              <div className="panel-header"><div>
                <h2><StepNumber n={1} />Mandatory courses</h2>
                <p className="muted">Failed and unattended courses. Tick the ones to take this term and save; they are counted first against the allowed hours.</p>
              </div></div>
              <DataTable
                caption="Mandatory courses"
                columns={columns}
                rows={mandatoryCourses.map((candidate) => ({ ...candidate, id: candidate.course.id }))}
                emptyTitle="No mandatory courses yet"
                emptyDescription="Failed and unattended courses appear here."
              />
              {notOffered.length > 0 && <p className="muted advising-schedule-hint">A course that is not offered this term cannot be included.</p>}
              {mandatoryCourses.length > 0 && canEdit && (
                <div className="advising-schedule-actions">
                  <button type="button" className="button button-primary" disabled={selection === null || saving} onClick={() => run(() => updateMandatoryCourses(user, studentId, selectedIds), 'The mandatory courses were saved in the draft.')}>
                    <Save size={16} aria-hidden="true" />{saving ? 'Saving...' : 'Save mandatory courses'}
                  </button>
                </div>
              )}
            </section>

            {draft.term && (
              <section className="panel">
                <div className="panel-header"><div>
                  <h2><StepNumber n={2} />Other courses and groups</h2>
                  <p className="muted">Add the other courses the student is eligible for, then assign each course's lecture, tutorial and lab groups. Every change saves straight into this draft.</p>
                </div></div>
                <div className="advising-schedule-actions">
                  {draft.schedule
                    ? <Link className="button button-primary" to={coursesLink}>Add courses and assign groups<ArrowRight size={16} aria-hidden="true" /></Link>
                    : <p className="muted">Create the draft first.</p>}
                </div>
              </section>
            )}

            {/* Req 79-82 */}
            {draft.term && draft.schedule && <ScheduleLifecyclePanel step={3} studentId={studentId} onChanged={(text) => { setFailure(null); setMessage(text); retry(); }} />}

            <SchedulingPreferencesPanel studentId={studentId} />
          </>
        )}
      </ResourceState>
    </section>
  );
}
