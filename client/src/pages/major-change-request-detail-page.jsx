import { useState } from 'react';
import { CircleCheck, CircleX } from 'lucide-react';
import { useParams } from 'react-router-dom';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { formatMajor, formatMajorChange, MajorComparison } from '../components/major-comparison.jsx';
import { NoteField } from '../components/note-field.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useResource } from '../hooks/use-resource.js';
import { decideMajorChangeRequest, getMajorChangeRequest } from '../services/major-change-request-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/major-change-requests.css';

// What approving does to the student, in one sentence
const approvalEffect = ({ fromMajor, toMajor }) => (fromMajor
  ? `The student's major becomes ${toMajor}, and they become an advising student with the transfer reason. Assign them an advisor afterwards.`
  : `${toMajor} becomes the student's major, and the undeclared-major advising reason is removed.`);

// /major-change-requests/:requestId (Sprint 3): the Coordinator approves or rejects
export default function MajorChangeRequestDetailPage() {
  const { requestId } = useParams();
  const { data, status, error, retry } = useResource(getMajorChangeRequest, [requestId]);
  const [decision, setDecision] = useState(null);
  const [responseNote, setResponseNote] = useState('');
  const [message, setMessage] = useState(null);

  async function confirmDecision() {
    await decideMajorChangeRequest(null, requestId, { decision, responseNote: responseNote.trim() });
    setMessage(decision === 'Approved'
      ? `The request was approved. ${approvalEffect(data.request)} The student has been notified.`
      : 'The request was rejected. The student keeps their major and has been notified.');
    setDecision(null);
    setResponseNote('');
    retry();
  }

  const request = data?.request;
  const isPending = request?.status === 'Pending';
  const blocker = data?.approvalBlocker;

  return (
    <section className="page-stack" aria-label="Major-change request">
      <PageHeading
        eyebrow="Requests"
        title={request ? `Major change for ${request.student.fullName}` : 'Major-change request'}
        description="Check what the student keeps and needs in the new major, then approve or reject. Only pending requests can be decided."
        backTo="/major-change-requests"
        backLabel="Back to major-change requests"
        actions={isPending && (
          <>
            <button type="button" className="button button-secondary" onClick={() => { setMessage(null); setDecision('Rejected'); }}><CircleX size={16} aria-hidden="true" />Reject request</button>
            <button type="button" className="button button-primary" disabled={Boolean(blocker)} onClick={() => { setMessage(null); setDecision('Approved'); }}><CircleCheck size={16} aria-hidden="true" />Approve request</button>
          </>
        )}
      />
      {message && <div className="notice" role="status">{message}</div>}
      {isPending && blocker && <div className="notice notice-warning" role="status">This request cannot be approved yet: {blocker}</div>}
      <ResourceState status={status} error={error} onRetry={retry}>
        {request && (
          <>
            <section className="panel">
              <div className="panel-header"><h2>Request details</h2><StatusBadge status={request.status} /></div>
              <dl className="detail-grid">
                <div className="detail-item"><dt className="detail-label">Student ID</dt><dd className="detail-value">{request.student.studentId}</dd></div>
                <div className="detail-item"><dt className="detail-label">Requested change</dt><dd className="detail-value">{formatMajorChange(request)}</dd></div>
                <div className="detail-item"><dt className="detail-label">Major now</dt><dd className="detail-value">{formatMajor(request.student.major)}</dd></div>
                <div className="detail-item"><dt className="detail-label">Semester</dt><dd className="detail-value">{request.student.currentSemester}</dd></div>
                <div className="detail-item"><dt className="detail-label">Student type</dt><dd className="detail-value">{request.student.studentType}</dd></div>
                <div className="detail-item"><dt className="detail-label">Submitted</dt><dd className="detail-value"><time dateTime={request.createdAt}>{formatDateTime(request.createdAt)}</time></dd></div>
                <div className="detail-item"><dt className="detail-label">Student's reason</dt><dd className="detail-value">{request.reason}</dd></div>
                <div className="detail-item"><dt className="detail-label">Decided by</dt><dd className="detail-value">{request.decidedBy ?? 'Not available'}</dd></div>
                <div className="detail-item"><dt className="detail-label">Decided</dt><dd className="detail-value">{request.decidedAt ? <time dateTime={request.decidedAt}>{formatDateTime(request.decidedAt)}</time> : 'Not available'}</dd></div>
                <div className="detail-item"><dt className="detail-label">Response note</dt><dd className="detail-value">{request.responseNote || 'Not available'}</dd></div>
              </dl>
            </section>
            <section className="panel">
              <h2>{request.fromMajor ? `From ${request.fromMajor} to ${request.toMajor}` : `Declaring ${request.toMajor}`}</h2>
              <MajorComparison comparison={data.comparison} />
            </section>
          </>
        )}
      </ResourceState>
      {decision && (
        <ConfirmationDialog
          open
          title={decision === 'Approved' ? 'Approve this major change?' : 'Reject this major change?'}
          confirmLabel={decision === 'Approved' ? 'Approve request' : 'Reject request'}
          tone={decision === 'Approved' ? 'primary' : 'danger'}
          onCancel={() => { setDecision(null); setResponseNote(''); }}
          onConfirm={confirmDecision}
        >
          <p>
            {decision === 'Approved' ? approvalEffect(request) : 'The student keeps their current major.'} The student is notified, and a decision cannot be changed.
          </p>
          <NoteField
            id="major-change-response-note"
            label="Response note (optional)"
            placeholder="Explain your decision to the student."
            value={responseNote}
            onChange={(event) => setResponseNote(event.target.value)}
          />
        </ConfirmationDialog>
      )}
    </section>
  );
}
