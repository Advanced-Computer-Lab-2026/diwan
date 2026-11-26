import { useState } from 'react';
import { CircleCheck, CircleX, Undo2 } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { NoteField } from '../components/note-field.jsx';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import ExtraHoursRequestDetails from '../components/extra-hours-request-details.jsx';
import ExtraHoursSettlementPanel from '../components/extra-hours-settlement-panel.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { usePendingWorkBackLink } from '../hooks/use-pending-work-back-link.js';
import { useResource } from '../hooks/use-resource.js';
import { decideExtraHoursRequest, getExtraHoursRequest, withdrawExtraHoursRequest } from '../services/extra-hours-service.js';
import { formatCreditHours, formatDateTime } from '../utils/format.js';
import '../styles/extra-hours-requests.css';

// /extra-hours-requests/:requestId (req 84, 87, 95, 96)
export default function ExtraHoursRequestDetailPage() {
  const pendingWorkBack = usePendingWorkBackLink();
  const { requestId } = useParams();
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(getExtraHoursRequest, [requestId]);
  const [decision, setDecision] = useState(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const [responseNote, setResponseNote] = useState('');
  const [message, setMessage] = useState(null);

  async function confirmDecision() {
    if (!responseNote.trim()) throw new Error('Enter a response note.');
    await decideExtraHoursRequest(user, requestId, { decision, responseNote });
    setMessage(decision === 'Approved'
      ? 'The request was approved and is now awaiting the student\'s payment choice. No hours are active yet.'
      : 'The request was rejected.');
    setDecision(null);
    retry();
  }

  async function confirmWithdraw() {
    await withdrawExtraHoursRequest(user, requestId);
    setMessage('The request was withdrawn.');
    setWithdrawing(false);
    retry();
  }

  const request = data?.request;
  const isPending = request?.status === 'Pending';
  const canDecide = isPending && user.role === 'coordinator';
  const canWithdraw = isPending && user.role === 'advisor' && request.requestedBy.id === user.id;

  return (
    <section className="page-stack" aria-label="Extra-hours request">
      <PageHeading
        eyebrow="Requests"
        title={request ? `Extra hours for ${request.student.fullName}` : 'Extra-hours request'}
        description="Approval confirms the rules and the cost; it does not activate the hours or add the courses."
        backTo="/extra-hours-requests"
        backLabel="Back to extra-hours requests" {...pendingWorkBack}
        actions={(canDecide && (
          <>
            <button type="button" className="button button-secondary" onClick={() => setDecision('Rejected')}><CircleX size={16} aria-hidden="true" />Reject request</button>
            <button type="button" className="button button-primary" onClick={() => setDecision('Approved')}><CircleCheck size={16} aria-hidden="true" />Approve request</button>
          </>
        )) || (canWithdraw && (
          <button type="button" className="button button-secondary" onClick={() => setWithdrawing(true)}><Undo2 size={16} aria-hidden="true" />Withdraw request</button>
        ))}
      />
      {message && <div className="notice" role="status">{message}</div>}
      <ResourceState status={status} error={error} onRetry={retry}>
        {request && (
          <>
            <section className="panel">
              <div className="panel-header"><h2>Request details</h2><StatusBadge status={request.status} /></div>
              <dl className="detail-grid">
                <div className="detail-item"><dt className="detail-label">Student ID</dt><dd className="detail-value">{request.student.studentId}</dd></div>
                <div className="detail-item"><dt className="detail-label">Student email</dt><dd className="detail-value">{request.student.email}</dd></div>
                <div className="detail-item"><dt className="detail-label">Term</dt><dd className="detail-value">{request.term.season} {request.term.academicYear}</dd></div>
                <div className="detail-item"><dt className="detail-label">Requesting Advisor</dt><dd className="detail-value">{request.requestedBy.fullName} ({request.requestedBy.email})</dd></div>
                <div className="detail-item"><dt className="detail-label">Submitted</dt><dd className="detail-value"><time dateTime={request.createdAt}>{formatDateTime(request.createdAt)}</time></dd></div>
                <div className="detail-item"><dt className="detail-label">Advisor note</dt><dd className="detail-value">{request.note || 'Not available'}</dd></div>
                <div className="detail-item"><dt className="detail-label">On probation</dt><dd className="detail-value">{request.eligibility.isProbation ? 'Yes, extra hours are not allowed' : 'No'}</dd></div>
                <div className="detail-item"><dt className="detail-label">Graduating within a year</dt><dd className="detail-value">{request.eligibility.graduatingWithinYear ? 'Yes, accepted graduation plan' : 'No'}</dd></div>
                <div className="detail-item"><dt className="detail-label">Standard allowance</dt><dd className="detail-value">{request.eligibility.standardAllowance == null ? 'Not available' : formatCreditHours(request.eligibility.standardAllowance)}</dd></div>
                <div className="detail-item"><dt className="detail-label">Maximum total</dt><dd className="detail-value">{request.eligibility.maximumHours == null ? 'Not available' : formatCreditHours(request.eligibility.maximumHours)}</dd></div>
                <div className="detail-item"><dt className="detail-label">Decided by</dt><dd className="detail-value">{request.decidedBy ?? 'Not available'}</dd></div>
                <div className="detail-item"><dt className="detail-label">Response note</dt><dd className="detail-value">{request.responseNote || 'Not available'}</dd></div>
                <div className="detail-item"><dt className="detail-label">Settlement option</dt><dd className="detail-value">{request.settlementOption ?? 'Not available'}</dd></div>
                <div className="detail-item"><dt className="detail-label">Settlement status</dt><dd className="detail-value"><StatusBadge status={request.settlementStatus} /></dd></div>
              </dl>
            </section>
            <ExtraHoursSettlementPanel request={request} />
            <ExtraHoursRequestDetails request={{ ...request, history: request.history.map((entry, index) => ({ ...entry, key: index })) }} />
          </>
        )}
      </ResourceState>
      <ConfirmationDialog
        open={Boolean(decision)}
        title={decision === 'Approved' ? 'Approve this request?' : 'Reject this request?'}
        confirmLabel={decision === 'Approved' ? 'Approve request' : 'Reject request'}
        tone={decision === 'Approved' ? 'primary' : 'danger'}
        onCancel={() => setDecision(null)}
        onConfirm={confirmDecision}
      >
        <p>{decision === 'Approved' ? 'The student can then settle the cost. No hours or courses activate until they do.' : 'The student will not receive these hours.'} A decided request cannot be changed.</p>
        <NoteField
          id="response-note"
          label="Response note"
          placeholder="Explain your decision on the extra hours."
          required
          value={responseNote}
          onChange={(event) => setResponseNote(event.target.value)}
        />
      </ConfirmationDialog>
      <ConfirmationDialog
        open={withdrawing}
        title="Withdraw this request?"
        confirmLabel="Withdraw request"
        tone="danger"
        onCancel={() => setWithdrawing(false)}
        onConfirm={confirmWithdraw}
      >
        <p>The Coordinator will no longer be able to decide it. A withdrawn request cannot be reopened.</p>
      </ConfirmationDialog>
    </section>
  );
}
