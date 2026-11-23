import { useState } from 'react';
import { ArrowRight, Save, Send, Trash2 } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import UnsavedChangesGuard from '../components/unsaved-changes-guard.jsx';
import { useResource } from '../hooks/use-resource.js';
import {
  createGraduationPlan, deleteGraduationPlan, getGraduationPlanOptions, submitGraduationPlan, updateGraduationPlan,
} from '../services/graduation-plan-service.js';
import { formatCreditHours, formatDateTime } from '../utils/format.js';
import '../styles/catalogue.css';
import '../styles/graduation-plans.css';

const termName = (term) => `${term.season} ${term.academicYear}`;
const savedAssignments = (plan) => Object.fromEntries((plan?.entries ?? []).map(({ course, term }) => [course.id, term.id]));
const sameAssignments = (left, right) => Object.keys({ ...left, ...right }).every((key) => (left[key] ?? '') === (right[key] ?? ''));

// /students/:studentId/graduation-plan (reqs 103-107): the Advisor's planner
export default function GraduationPlanFormPage() {
  const { studentId } = useParams();
  const { data, status, error, retry } = useResource(getGraduationPlanOptions, [studentId]);
  const [edited, setEdited] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);
  const [message, setMessage] = useState(null);
  const [confirming, setConfirming] = useState(null);

  const options = data?.options;
  const plan = options?.plan;
  const saved = savedAssignments(plan);
  const assignments = edited ?? saved;
  // Req 103: a saved course that is no longer remaining, or a term that is no longer next, is dropped on save
  const remainingIds = new Set((options?.remaining ?? []).map(({ id }) => id));
  const termIds = new Set((options?.terms ?? []).map(({ id }) => id));
  const current = Object.fromEntries(Object.entries(assignments).filter(([courseId, termId]) => remainingIds.has(courseId) && termIds.has(termId)));
  const dirty = !sameAssignments(current, saved);
  const editable = options && (!plan || plan.status === 'Draft');
  const backTo = `/students/${encodeURIComponent(studentId)}`;
  // History is newest first; the latest return/accept is the first decision entry
  const lastDecision = plan?.history.find((entry) => entry.action === 'Rejected' || entry.action === 'Accepted');

  function assign(courseId, termId) {
    setFormError(null);
    setMessage(null);
    setEdited({ ...assignments, [courseId]: termId });
  }

  // Req 106: an unfinished plan can always be saved as a private draft
  async function save() {
    setSaving(true);
    setFormError(null);
    const entries = Object.entries(current).map(([courseId, termId]) => ({ courseId, termId }));
    try {
      if (plan) await updateGraduationPlan(null, plan.id, { entries });
      else await createGraduationPlan(null, { studentId, entries });
      setEdited(null);
      setMessage('The draft was saved. Only you can see it until you submit it.');
      retry();
    } catch (failure) {
      setFormError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  async function confirmAction() {
    if (confirming === 'delete') {
      await deleteGraduationPlan(null, plan.id);
      setMessage('The draft was deleted. You can start a new plan below.');
    } else {
      await submitGraduationPlan(null, plan.id);
      setMessage("The plan was submitted. It is read-only while it waits for the Coordinator's decision.");
    }
    setConfirming(null);
    setEdited(null);
    retry();
  }

  const hoursByTerm = (termId) => (options?.remaining ?? [])
    .filter(({ id }) => assignments[id] === termId)
    .reduce((sum, { creditHours }) => sum + creditHours, 0);

  const columns = [
    { key: 'course', label: 'Course', render: (row) => <><span className="course-code">{row.code}</span><div className="muted">{row.name}</div></> },
    { key: 'creditHours', label: 'Credit hours', render: (row) => formatCreditHours(row.creditHours) },
    { key: 'offeringSeasons', label: 'Offered in', render: (row) => row.offeringSeasons.join(', ') || 'Not available' },
    { key: 'prerequisites', label: 'Prerequisites', render: (row) => row.prerequisites.map(({ code }) => code).join(', ') || 'None' },
    {
      key: 'term',
      label: 'Term',
      render: (row) => (
        <>
          <label className="sr-only" htmlFor={`graduation-plan-term-${row.id}`}>Term for {row.code}</label>
          <select id={`graduation-plan-term-${row.id}`} value={assignments[row.id] ?? ''} disabled={!editable || saving} onChange={(event) => assign(row.id, event.target.value)}>
            <option value="">Not assigned</option>
            {options.terms.map((term) => <option key={term.id} value={term.id}>{termName(term)}</option>)}
          </select>
          {row.id === options.exitExamCourseId && <div className="muted">Covered by an approved exit exam</div>}
        </>
      ),
    },
  ];

  return (
    <section className="page-stack" aria-label="Graduation plan">
      <UnsavedChangesGuard dirty={dirty} busy={saving} />
      <PageHeading
        eyebrow="Graduation"
        title={options ? `Graduation plan for ${options.student.fullName}` : 'Graduation plan'}
        description="Assign every remaining course to the next Winter, Spring or Summer term, respecting offering seasons, prerequisites and each term's credit-hour limit."
        backTo={backTo}
        backLabel="Back to student"
        actions={plan && plan.status !== 'Draft' && (
          <Link className="button button-secondary" to={`/graduation-plans/${plan.id}`}>Open submitted plan<ArrowRight size={16} aria-hidden="true" /></Link>
        )}
      />
      {message && <div className="notice" role="status">{message}</div>}
      <ResourceState status={status} error={error} onRetry={retry}>
        {plan?.status === 'Draft' && lastDecision?.action === 'Rejected' && (
          <div className="notice" role="status">The Coordinator returned this plan on <time dateTime={lastDecision.at}>{formatDateTime(lastDecision.at)}</time>: {lastDecision.note}</div>
        )}
        {options && (
          <>
            <section className="panel">
              <div className="panel-header"><h2>Credit hours per term</h2>{plan ? <StatusBadge status={plan.status} /> : <StatusBadge status="Not Started" />}</div>
              <dl className="metric-grid">
                {options.terms.map((term) => (
                  <div key={term.id}>
                    <dt className="detail-label">{termName(term)}</dt>
                    <dd className="detail-value">{hoursByTerm(term.id)} of {term.creditHourLimit ?? 'Not available'} credit hours</dd>
                  </div>
                ))}
              </dl>
              {options.terms.length === 0 && <p className="muted">The next Winter, Spring and Summer terms have not been created yet.</p>}
            </section>
            <section className="panel">
              <div className="panel-header"><h2>Remaining courses</h2></div>
              {formError && <div className="form-error" role="alert">{formError}</div>}
              <DataTable
                caption="Remaining courses and their planned terms"
                columns={columns}
                rows={options.remaining}
                emptyTitle="No remaining courses"
                emptyDescription="This student has passed or is taking every course in their study plan."
              />
              {plan?.status === 'Draft' && options.issues.length > 0 && (
                <div className="graduation-plan-issues">
                  <h3>Before you can submit</h3>
                  <ul>{options.issues.map((issue) => <li key={issue.message}>{issue.message}</li>)}</ul>
                </div>
              )}
              {editable && (
                <div className="course-form-actions">
                  {plan && <button className="button button-secondary" type="button" disabled={saving} onClick={() => setConfirming('delete')}><Trash2 size={16} aria-hidden="true" />Delete draft</button>}
                  <button className="button button-secondary" type="button" disabled={saving || (plan && !dirty)} onClick={save}><Save size={16} aria-hidden="true" />{saving ? 'Saving...' : 'Save draft'}</button>
                  <button className="button button-primary" type="button" disabled={!plan || dirty || saving || options.issues.length > 0} onClick={() => setConfirming('submit')}><Send size={16} aria-hidden="true" />Submit plan</button>
                </div>
              )}
              {editable && dirty && <p className="muted">Save the draft before submitting it.</p>}
            </section>
          </>
        )}
      </ResourceState>
      <ConfirmationDialog
        open={Boolean(confirming)}
        title={confirming === 'delete' ? 'Delete this draft?' : 'Submit this graduation plan?'}
        confirmLabel={confirming === 'delete' ? 'Delete draft' : 'Submit plan'}
        tone={confirming === 'delete' ? 'danger' : 'primary'}
        onCancel={() => setConfirming(null)}
        onConfirm={confirmAction}
      >
        <p>
          {confirming === 'delete'
            ? 'The draft and its term assignments are removed. This cannot be undone.'
            : 'The Coordinator will accept it or return it to you. You cannot change it while it waits for a decision.'}
        </p>
      </ConfirmationDialog>
    </section>
  );
}
