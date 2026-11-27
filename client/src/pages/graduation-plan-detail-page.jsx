import { useState } from 'react';
import { CircleCheck, CircleX, Pencil } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { NoteField } from '../components/note-field.jsx';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { DataTable } from '../components/data-table.jsx';
import { GraduationPlanTerms } from '../components/graduation-plan-terms.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { usePendingWorkBackLink } from '../hooks/use-pending-work-back-link.js';
import { useResource } from '../hooks/use-resource.js';
import { decideGraduationPlan, getGraduationPlan } from '../services/graduation-plan-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/graduation-plans.css';

const HISTORY_COLUMNS = [
  { key: 'action', label: 'Action', render: (row) => <StatusBadge status={row.action} /> },
  { key: 'note', label: 'Note', render: (row) => row.note || 'Not available' },
  { key: 'at', label: 'When', render: (row) => <time dateTime={row.at}>{formatDateTime(row.at)}</time> },
];

// /graduation-plans/:planId (reqs 110, 113): one plan, and the Coordinator's decision
export default function GraduationPlanDetailPage() {
  const pendingWorkBack = usePendingWorkBackLink();
  const { planId } = useParams();
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(getGraduationPlan, [planId]);
  const [decision, setDecision] = useState(null);
  const [responseNote, setResponseNote] = useState('');
  const [message, setMessage] = useState(null);

  async function confirmDecision() {
    if (!responseNote.trim()) throw new Error('Enter a response note.');
    await decideGraduationPlan(user, planId, { decision, responseNote: responseNote.trim() });
    setMessage(decision === 'Accepted'
      ? 'The plan was accepted. The student can now see it.'
      : 'The plan was returned to its Advisor as a private draft to correct and resubmit.');
    setDecision(null);
    setResponseNote('');
    retry();
  }

  const plan = data?.plan;
  const canDecide = user.role === 'coordinator' && plan?.status === 'Submitted';
  const canEdit = user.role === 'advisor' && plan?.status === 'Draft';

  return (
    <section className="page-stack" aria-label="Graduation plan">
      <PageHeading
        eyebrow="Graduation"
        title={plan ? `Graduation plan for ${plan.student.fullName}` : 'Graduation plan'}
        description="Acceptance confirms the student can complete the remaining graduation requirements within one year. Rejection returns the plan to its Advisor."
        backTo="/graduation-plans"
        backLabel="Back to graduation plans" {...pendingWorkBack}
        actions={(canDecide && (
          <>
            <button type="button" className="button button-secondary" onClick={() => setDecision('Rejected')}><CircleX size={16} aria-hidden="true" />Reject plan</button>
            <button type="button" className="button button-primary" onClick={() => setDecision('Accepted')}><CircleCheck size={16} aria-hidden="true" />Accept plan</button>
          </>
        )) || (canEdit && (
          <Link className="button button-primary" to={`/students/${encodeURIComponent(plan.student.studentId)}/graduation-plan`}><Pencil size={16} aria-hidden="true" />Edit draft</Link>
        ))}
      />
      {message && <div className="notice" role="status">{message}</div>}
      <ResourceState status={status} error={error} onRetry={retry}>
        {plan && (
          <>
            <section className="panel">
              <div className="panel-header"><h2>Plan details</h2><StatusBadge status={plan.status} /></div>
              <dl className="detail-grid">
                <div className="detail-item"><dt className="detail-label">Student ID</dt><dd className="detail-value">{plan.student.studentId}</dd></div>
                <div className="detail-item"><dt className="detail-label">Advisor</dt><dd className="detail-value">{plan.advisor.fullName} ({plan.advisor.email})</dd></div>
                <div className="detail-item"><dt className="detail-label">Submitted</dt><dd className="detail-value">{plan.submittedAt ? <time dateTime={plan.submittedAt}>{formatDateTime(plan.submittedAt)}</time> : 'Not available'}</dd></div>
                <div className="detail-item"><dt className="detail-label">Decided by</dt><dd className="detail-value">{plan.decidedBy ?? 'Not available'}</dd></div>
                <div className="detail-item"><dt className="detail-label">Decided</dt><dd className="detail-value">{plan.decidedAt ? <time dateTime={plan.decidedAt}>{formatDateTime(plan.decidedAt)}</time> : 'Not available'}</dd></div>
                <div className="detail-item"><dt className="detail-label">Response note</dt><dd className="detail-value">{plan.responseNote || 'Not available'}</dd></div>
              </dl>
            </section>
            <section className="panel">
              <div className="panel-header"><h2>Courses by term</h2></div>
              <GraduationPlanTerms plan={plan} />
            </section>
            <section className="panel">
              <div className="panel-header"><h2>History</h2></div>
              <DataTable caption="Plan history" columns={HISTORY_COLUMNS} rows={plan.history.map((row, index) => ({ ...row, id: index }))} emptyTitle="No history yet" emptyDescription="Submissions and decisions appear here." />
            </section>
          </>
        )}
      </ResourceState>
      <ConfirmationDialog
        open={Boolean(decision)}
        title={decision === 'Accepted' ? 'Accept this graduation plan?' : 'Reject this graduation plan?'}
        confirmLabel={decision === 'Accepted' ? 'Accept plan' : 'Reject plan'}
        tone={decision === 'Accepted' ? 'primary' : 'danger'}
        onCancel={() => { setDecision(null); setResponseNote(''); }}
        onConfirm={confirmDecision}
      >
        <p>
          {decision === 'Accepted'
            ? 'The student will see this plan. An accepted plan cannot be changed.'
            : 'The plan goes back to its Advisor as a private draft to correct and resubmit.'} The student and the Advisor are notified.
        </p>
        <NoteField
          id="graduation-plan-response-note"
          label="Response note (required)"
          placeholder="Summarize your assessment of this plan."
          required
          value={responseNote}
          onChange={(event) => setResponseNote(event.target.value)}
        />
      </ConfirmationDialog>
    </section>
  );
}
