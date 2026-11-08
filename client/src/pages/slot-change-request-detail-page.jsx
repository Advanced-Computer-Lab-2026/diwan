import { useState } from 'react';
import { CircleCheck, CircleX } from 'lucide-react';
import { useParams } from 'react-router-dom';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { decideSlotChangeRequest, getSlotChangeRequest } from '../services/slot-change-request-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/slot-change-requests.css';

function SlotSummary({ slot }) {
  if (!slot) return 'Not available';
  return (
    <div className="slot-change-request-slot">
      <strong><span className="course-code">{slot.course?.code ?? 'Not available'}</span> {slot.type} {slot.groupNumber}{slot.lectureGroup ? ` · Lecture group ${slot.lectureGroup}` : ''}</strong>
      {slot.sessions.length > 0 && (
        <ul>
          {slot.sessions.map((session) => (
            <li key={`${session.day}-${session.startTime}`}>
              {session.day}, {session.startTime}–{session.endTime}, room {session.room}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function SlotChangeRequestDetailPage() {
  const { requestId } = useParams();
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(getSlotChangeRequest, [requestId]);
  const [decision, setDecision] = useState(null);
  const [replacementSlotId, setReplacementSlotId] = useState('');
  const [responseNote, setResponseNote] = useState('');
  const [message, setMessage] = useState('');

  const request = data?.request;
  const alternatives = data?.alternatives ?? [];
  const columns = [
    { key: 'slot', label: 'Alternative group', render: (slot) => <SlotSummary slot={slot} /> },
    { key: 'remainingCapacity', label: 'Remaining seats' },
    {
      key: 'clashes',
      label: 'Timetable clashes',
      render: (slot) => slot.clashes.length
        ? <ul className="slot-change-request-clashes">{slot.clashes.map((clash) => <li key={clash}>{clash}</li>)}</ul>
        : 'No clashes',
    },
  ];
  const availableAlternatives = alternatives.filter((slot) => slot.remainingCapacity > 0 && slot.clashes.length === 0);

  function openDecision(nextDecision) {
    setResponseNote('');
    setReplacementSlotId(availableAlternatives[0]?.id ?? '');
    setDecision(nextDecision);
  }

  async function confirmDecision() {
    if (decision === 'Approved' && !availableAlternatives.some((slot) => slot.id === replacementSlotId)) {
      throw new Error('Choose an alternative group with a seat and no timetable clash.');
    }
    await decideSlotChangeRequest(user, requestId, {
      decision,
      ...(decision === 'Approved' ? { replacementSlotId } : {}),
      responseNote,
    });
    setMessage(decision === 'Approved'
      ? 'The request was approved and the student schedule was updated.'
      : 'The request was rejected and the student has been notified.');
    setDecision(null);
    retry();
  }

  return (
    <section className="page-stack" aria-label="Slot-change request details">
      <PageHeading
        eyebrow="Requests"
        title={request ? `Request from ${request.student.fullName}` : 'Slot-change request'}
        description="Compare the requested group with alternatives, seats and schedule clashes before deciding."
        backTo="/slot-change-requests"
        backLabel="Back to slot-change requests"
        actions={request?.status === 'Pending' && data.canReject ? (
          <>
            <button type="button" className="button button-secondary" onClick={() => openDecision('Rejected')}><CircleX size={16} aria-hidden="true" />Reject request</button>
            {data.canApprove && availableAlternatives.length > 0 && <button type="button" className="button button-primary" onClick={() => openDecision('Approved')}><CircleCheck size={16} aria-hidden="true" />Approve request</button>}
          </>
        ) : null}
      />
      {message && <div className="notice" role="status">{message}</div>}
      {request?.status === 'Pending' && !data?.canReject && (
        <div className="notice notice-warning" role="note">The advising deadline has passed, so this request can no longer be decided.</div>
      )}
      {request?.status === 'Pending' && data?.canReject && !data?.canApprove && (
        <div className="notice notice-warning" role="note">The schedule is no longer ready for review or the requested slot is no longer assigned. You can reject this request, but cannot approve it.</div>
      )}

      <ResourceState status={status} error={error} onRetry={retry}>
        {request && <>
          <section className="panel">
            <div className="panel-header"><h2>Request details</h2><StatusBadge status={request.status} /></div>
            <dl className="detail-grid">
              <div className="detail-item"><dt className="detail-label">Student ID</dt><dd className="detail-value">{request.student.studentId}</dd></div>
              <div className="detail-item"><dt className="detail-label">Student email</dt><dd className="detail-value">{request.student.email}</dd></div>
              <div className="detail-item"><dt className="detail-label">Assigned advisor</dt><dd className="detail-value">{request.advisor?.fullName ?? 'Not available'}</dd></div>
              <div className="detail-item"><dt className="detail-label">Submitted</dt><dd className="detail-value"><time dateTime={request.createdAt}>{formatDateTime(request.createdAt)}</time></dd></div>
              <div className="detail-item"><dt className="detail-label">Student preference</dt><dd className="detail-value">{request.note || 'Not available'}</dd></div>
              <div className="detail-item"><dt className="detail-label">Response note</dt><dd className="detail-value">{request.responseNote || 'Not available'}</dd></div>
            </dl>
          </section>

          <section className="panel">
            <div className="panel-header"><h2>Current assigned group</h2></div>
            <SlotSummary slot={request.currentSlot} />
            {data.scheduleStatus && <p className="muted">Schedule status: {data.scheduleStatus}</p>}
          </section>

          <section className="panel">
            <div className="panel-header"><h2>Available alternatives</h2></div>
            <DataTable
              columns={columns}
              rows={alternatives}
              caption="Alternative groups, remaining seats and timetable clashes"
              emptyTitle="No alternative groups available"
              emptyDescription="There are no other published groups for this course component."
            />
          </section>
        </>}
      </ResourceState>

      <ConfirmationDialog
        open={Boolean(decision)}
        title={decision === 'Approved' ? 'Approve this request?' : 'Reject this request?'}
        confirmLabel={decision === 'Approved' ? 'Approve request' : 'Reject request'}
        tone={decision === 'Approved' ? 'primary' : 'danger'}
        onCancel={() => setDecision(null)}
        onConfirm={confirmDecision}
      >
        {decision === 'Approved' && (
          <div className="slot-change-request-field">
            <label htmlFor="replacement-slot">Replacement group</label>
            <select id="replacement-slot" value={replacementSlotId} onChange={(event) => setReplacementSlotId(event.target.value)}>
              <option value="">Choose a group</option>
              {alternatives.map((slot) => (
                <option key={slot.id} value={slot.id} disabled={slot.remainingCapacity < 1 || slot.clashes.length > 0}>
                  {slot.course?.code} {slot.type} {slot.groupNumber} · {slot.remainingCapacity} seats{slot.clashes.length ? ' · clash' : ''}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="slot-change-request-field">
          <label htmlFor="staff-response-note">Response note (optional)</label>
          <textarea id="staff-response-note" maxLength={500} value={responseNote} onChange={(event) => setResponseNote(event.target.value)} />
        </div>
        <p>{decision === 'Approved'
          ? 'The selected group will replace the current group in the student schedule. This decision cannot be changed.'
          : 'The student will be notified. This decision cannot be changed.'}</p>
      </ConfirmationDialog>
    </section>
  );
}
