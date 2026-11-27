import { useState } from 'react';
import { CircleCheck, CircleX } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { NoteField } from '../components/note-field.jsx';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { usePendingWorkBackLink } from '../hooks/use-pending-work-back-link.js';
import { useResource } from '../hooks/use-resource.js';
import { decideExitExamRequest, getExitExamRequest } from '../services/exit-exam-service.js';
import { formatCreditHours, formatDateTime } from '../utils/format.js';
import '../styles/exit-exam-requests.css';

// /exit-exam-requests/:requestId (req 109): the Coordinator approves or rejects with a note
export default function ExitExamRequestDetailPage() {
  const pendingWorkBack = usePendingWorkBackLink();
  const { requestId } = useParams();
  const { data, status, error, retry } = useResource(getExitExamRequest, [requestId]);
  const [decision, setDecision] = useState(null);
  const [responseNote, setResponseNote] = useState('');
  const [message, setMessage] = useState(null);

  async function confirmDecision() {
    if (!responseNote.trim()) throw new Error('Enter a response note.');
    await decideExitExamRequest(null, requestId, { decision, responseNote: responseNote.trim() });
    setMessage(decision === 'Approved'
      ? 'The exit exam was approved. The course can be covered by an exit exam in the graduation plan.'
      : 'The exit exam was rejected. The Advisor must place the course in a valid term.');
    setDecision(null);
    setResponseNote('');
    retry();
  }

  const request = data?.request;
  const isPending = request?.status === 'Pending';

  return (
    <section className="page-stack" aria-label="Exit-exam request">
      <PageHeading
        eyebrow="Graduation"
        title={request ? `Exit exam for ${request.student.fullName}` : 'Exit-exam request'}
        description="Approval lets the course be covered by an exit exam. Rejection means the Advisor must place it in a valid term."
        backTo="/exit-exam-requests"
        backLabel="Back to exit-exam requests" {...pendingWorkBack}
        actions={isPending && (
          <>
            <button type="button" className="button button-secondary" onClick={() => setDecision('Rejected')}><CircleX size={16} aria-hidden="true" />Reject request</button>
            <button type="button" className="button button-primary" onClick={() => setDecision('Approved')}><CircleCheck size={16} aria-hidden="true" />Approve request</button>
          </>
        )}
      />
      {message && <div className="notice" role="status">{message}</div>}
      <ResourceState status={status} error={error} onRetry={retry}>
        {request && (
          <section className="panel">
            <div className="panel-header"><h2>Request details</h2><StatusBadge status={request.status} /></div>
            <dl className="detail-grid">
              <div className="detail-item"><dt className="detail-label">Student ID</dt><dd className="detail-value">{request.student.studentId}</dd></div>
              <div className="detail-item"><dt className="detail-label">Course</dt><dd className="detail-value"><span className="course-code">{request.course.code}</span> {request.course.name}, {formatCreditHours(request.course.creditHours)}</dd></div>
              <div className="detail-item"><dt className="detail-label">Requesting Advisor</dt><dd className="detail-value">{request.requestedBy}</dd></div>
              <div className="detail-item"><dt className="detail-label">Submitted</dt><dd className="detail-value"><time dateTime={request.createdAt}>{formatDateTime(request.createdAt)}</time></dd></div>
              <div className="detail-item"><dt className="detail-label">Why it cannot be repeated</dt><dd className="detail-value">{request.reason}</dd></div>
              <div className="detail-item"><dt className="detail-label">Decided by</dt><dd className="detail-value">{request.decidedBy ?? 'Not available'}</dd></div>
              <div className="detail-item"><dt className="detail-label">Decided</dt><dd className="detail-value">{request.decidedAt ? <time dateTime={request.decidedAt}>{formatDateTime(request.decidedAt)}</time> : 'Not available'}</dd></div>
              <div className="detail-item"><dt className="detail-label">Response note</dt><dd className="detail-value">{request.responseNote || 'Not available'}</dd></div>
            </dl>
          </section>
        )}
      </ResourceState>
      {decision && (
        <ConfirmationDialog
          open
          title={decision === 'Approved' ? 'Approve this exit exam?' : 'Reject this exit exam?'}
          confirmLabel={decision === 'Approved' ? 'Approve request' : 'Reject request'}
          tone={decision === 'Approved' ? 'primary' : 'danger'}
          onCancel={() => { setDecision(null); setResponseNote(''); }}
          onConfirm={confirmDecision}
        >
          <p>
            {decision === 'Approved'
              ? `${request.course.code} can then be covered by an exit exam in the graduation plan.`
              : `The Advisor will have to place ${request.course.code} in a valid term.`} The student is notified, and a decision cannot be changed.
          </p>
          <NoteField
            id="exit-exam-response-note"
            label="Response note (required)"
            placeholder="Explain your decision on the exit exam."
            required
            value={responseNote}
            onChange={(event) => setResponseNote(event.target.value)}
          />
        </ConfirmationDialog>
      )}
    </section>
  );
}
