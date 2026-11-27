import { useState } from 'react';
import { CircleCheck, CircleX } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { NoteField } from '../components/note-field.jsx';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { usePendingWorkBackLink } from '../hooks/use-pending-work-back-link.js';
import { useResource } from '../hooks/use-resource.js';
import { decideMandatoryCourseRemoval, getMandatoryCourseRemoval } from '../services/mandatory-course-removal-service.js';
import { formatCreditHours, formatDateTime } from '../utils/format.js';
import '../styles/mandatory-course-removals.css';

// /mandatory-course-removals/:removalId (req 68-69)
export default function MandatoryCourseRemovalDetailPage() {
  const pendingWorkBack = usePendingWorkBackLink();
  const { removalId } = useParams();
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(getMandatoryCourseRemoval, [removalId]);
  const [decision, setDecision] = useState(null);
  const [responseNote, setResponseNote] = useState('');
  const [message, setMessage] = useState(null);

  async function confirmDecision() {
    if (!responseNote.trim()) throw new Error('Enter a response note.');
    await decideMandatoryCourseRemoval(user, removalId, { decision, responseNote });
    setMessage(decision === 'Approved'
      ? 'The request was approved. The course is no longer mandatory and was removed from any unprocessed draft.'
      : 'The request was rejected. The course stays mandatory.');
    setDecision(null);
    retry();
  }

  const removal = data?.removal;
  const isPending = removal?.status === 'Pending';

  return (
    <section className="page-stack" aria-label="Mandatory-course removal request">
      <PageHeading
        eyebrow="Requests"
        title={removal ? `Removal request for ${removal.student.fullName}` : 'Removal request'}
        description="Approval removes the course from the mandatory list and any unprocessed draft. Rejection leaves it mandatory."
        backTo="/mandatory-course-removals"
        backLabel="Back to mandatory-course removals" {...pendingWorkBack}
        actions={isPending && (
          <>
            <button type="button" className="button button-secondary" onClick={() => setDecision('Rejected')}><CircleX size={16} aria-hidden="true" />Reject request</button>
            <button type="button" className="button button-primary" onClick={() => setDecision('Approved')}><CircleCheck size={16} aria-hidden="true" />Approve request</button>
          </>
        )}
      />
      {message && <div className="notice" role="status">{message}</div>}
      <ResourceState status={status} error={error} onRetry={retry}>
        {removal && (
          <section className="panel">
            <div className="panel-header"><h2>Request details</h2><StatusBadge status={removal.status} /></div>
            <dl className="detail-grid">
              <div className="detail-item"><dt className="detail-label">Student ID</dt><dd className="detail-value">{removal.student.studentId}</dd></div>
              <div className="detail-item"><dt className="detail-label">Student email</dt><dd className="detail-value">{removal.student.email}</dd></div>
              <div className="detail-item"><dt className="detail-label">Course</dt><dd className="detail-value"><span className="course-code">{removal.course.code}</span> {removal.course.name}</dd></div>
              <div className="detail-item"><dt className="detail-label">Credit hours</dt><dd className="detail-value">{formatCreditHours(removal.course.creditHours)}</dd></div>
              <div className="detail-item"><dt className="detail-label">Requesting Advisor</dt><dd className="detail-value">{removal.requestedBy.fullName} ({removal.requestedBy.email})</dd></div>
              <div className="detail-item"><dt className="detail-label">Submitted</dt><dd className="detail-value"><time dateTime={removal.createdAt}>{formatDateTime(removal.createdAt)}</time></dd></div>
              <div className="detail-item"><dt className="detail-label">Reason</dt><dd className="detail-value">{removal.reason}</dd></div>
              <div className="detail-item"><dt className="detail-label">Advisor note</dt><dd className="detail-value">{removal.note}</dd></div>
              <div className="detail-item"><dt className="detail-label">Decided by</dt><dd className="detail-value">{removal.decidedBy ?? 'Not available'}</dd></div>
              <div className="detail-item"><dt className="detail-label">Decided</dt><dd className="detail-value">{removal.decidedAt ? <time dateTime={removal.decidedAt}>{formatDateTime(removal.decidedAt)}</time> : 'Not available'}</dd></div>
              <div className="detail-item"><dt className="detail-label">Response note</dt><dd className="detail-value">{removal.responseNote || 'Not available'}</dd></div>
            </dl>
          </section>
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
        <p>{decision === 'Approved' ? 'The course will stop being mandatory and leave any unprocessed draft.' : 'The course will stay mandatory.'} A decided request cannot be changed.</p>
        <NoteField
          id="response-note"
          label="Response note"
          placeholder="Explain your decision on the course removal."
          required
          value={responseNote}
          onChange={(event) => setResponseNote(event.target.value)}
        />
      </ConfirmationDialog>
    </section>
  );
}
