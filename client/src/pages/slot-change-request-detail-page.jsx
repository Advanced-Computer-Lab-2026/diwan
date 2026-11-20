import { useState } from 'react';
import { CircleCheck, CircleX } from 'lucide-react';
import { useParams } from 'react-router-dom';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { WeeklyGrid } from '../components/weekly-grid.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { decideSlotChangeRequest, getSlotChangeWorkspace } from '../services/slot-change-request-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/slot-change-requests.css';

const sessionText = (session) => `${session.day}, ${session.startTime}–${session.endTime}, room ${session.room}`;

function SlotLines({ slot }) {
  if (!slot) return 'Not available';
  return (
    <>
      <strong><span className="course-code">{slot.course?.code ?? 'Not available'}</span> {slot.type} {slot.groupNumber}</strong>
      {slot.sessions?.length > 0 && <ul>{slot.sessions.map((session) => <li key={`${session.day}-${session.startTime}`}>{sessionText(session)}</li>)}</ul>}
    </>
  );
}

function comparisonBoxes(request, chosen, schedule) {
  const current = request.currentSlot;
  const calendar = schedule?.calendar ?? (current?.sessions ?? []).map((session) => ({
    day: session.day,
    startTime: session.startTime,
    room: session.room,
    type: current.type,
    groupNumber: current.groupNumber,
    code: current.course?.code,
  }));
  const boxes = calendar.map((entry) => {
    const isCurrent = entry.code === current?.course?.code && entry.type === current?.type && entry.groupNumber === current?.groupNumber;
    return {
      key: `${entry.code}-${entry.type}-${entry.groupNumber}-${entry.day}-${entry.startTime}`,
      day: entry.day,
      startTime: entry.startTime,
      group: isCurrent ? 'Original slot' : `${entry.type} ${entry.groupNumber}`,
      course: entry.code,
      room: isCurrent ? `${entry.type} ${entry.groupNumber} · ${entry.room}` : entry.room,
      state: isCurrent ? 'current' : 'week',
    };
  });
  if (chosen) {
    const blocked = chosen.remainingCapacity < 1 || chosen.clashes.length > 0;
    for (const session of chosen.sessions) {
      boxes.push({
        key: `replacement-${chosen.id}-${session.day}-${session.startTime}`,
        day: session.day,
        startTime: session.startTime,
        group: 'Replacement slot',
        course: chosen.course?.code ?? current?.course?.code,
        room: `${chosen.type} ${chosen.groupNumber} · ${session.room}`,
        state: blocked ? 'clash' : 'replacement',
      });
    }
  }
  return boxes;
}

export default function SlotChangeRequestDetailPage() {
  const { requestId } = useParams();
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(getSlotChangeWorkspace, [requestId]);
  const [decision, setDecision] = useState(null);
  const [replacementSlotId, setReplacementSlotId] = useState('');
  const [responseNote, setResponseNote] = useState('');
  const [message, setMessage] = useState('');

  const request = data?.request;
  const alternatives = data?.alternatives ?? [];
  const chosen = alternatives.find((slot) => slot.id === replacementSlotId) ?? null;
  const selectable = (slot) => Boolean(slot?.id && data?.canApprove && slot.remainingCapacity > 0 && slot.clashes.length === 0);

  function openDecision(nextDecision) {
    setResponseNote('');
    setDecision(nextDecision);
  }

  async function confirmDecision() {
    if (decision === 'Approved' && !selectable(chosen ?? {})) {
      throw new Error('Choose a replacement slot with a seat and no timetable clash.');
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
    setReplacementSlotId('');
    retry();
  }

  return (
    <section className="page-stack slot-change-page" aria-label="Slot-change request details">
      <PageHeading
        eyebrow="Requests"
        title={request ? `Request from ${request.student.fullName}` : 'Slot-change request'}
        description="Compare the original slot with the available alternatives, remaining seats and timetable clashes."
        backTo="/slot-change-requests"
        backLabel="Back to slot-change requests"
        actions={request?.status === 'Pending' && data.canReject ? (
          <button type="button" className="button button-secondary" onClick={() => openDecision('Rejected')}><CircleX size={16} aria-hidden="true" />Reject request</button>
        ) : null}
      />
      {message && <div className="notice" role="status">{message}</div>}
      {request?.status === 'Pending' && !data?.canReject && (
        <div className="notice notice-warning" role="note">The advising deadline has passed, so this request can no longer be decided.</div>
      )}
      {request?.status === 'Pending' && data?.canReject && !data?.canApprove && (
        <div className="notice notice-warning" role="note">The schedule is no longer ready for review or the original slot is no longer assigned. You can reject this request, but cannot approve it.</div>
      )}

      <ResourceState status={status} error={error} onRetry={retry}>
        {request && <>
          <section className="panel">
            <div className="panel-header"><h2>Request details</h2><StatusBadge status={request.status} /></div>
            <dl className="detail-grid">
              <div className="detail-item"><dt className="detail-label">Student ID</dt><dd className="detail-value">{request.student.studentId}</dd></div>
              <div className="detail-item"><dt className="detail-label">Student email</dt><dd className="detail-value">{request.student.email}</dd></div>
              <div className="detail-item"><dt className="detail-label">Assigned advisor</dt><dd className="detail-value">{request.advisor?.fullName ?? 'Not available'}</dd></div>
              <div className="detail-item"><dt className="detail-label">Schedule</dt><dd className="detail-value">{data.scheduleStatus ? <StatusBadge status={data.scheduleStatus} /> : 'Not available'}</dd></div>
              <div className="detail-item"><dt className="detail-label">Submitted</dt><dd className="detail-value"><time dateTime={request.createdAt}>{formatDateTime(request.createdAt)}</time></dd></div>
              <div className="detail-item"><dt className="detail-label">Preference note</dt><dd className="detail-value">{request.note || 'Not available'}</dd></div>
              <div className="detail-item"><dt className="detail-label">Response note</dt><dd className="detail-value">{request.responseNote || 'Not available'}</dd></div>
            </dl>
          </section>

          <section className="panel">
            <div className="panel-header">
              <div>
                <h2>Original slot and alternatives</h2>
                <p className="muted">The original slot is the one the student asked to change. The replacement slot appears on the weekly schedule after you select an alternative.</p>
              </div>
            </div>
            <ul className="slot-change-legend">
              <li><span className="slot-change-swatch slot-change-swatch-week" aria-hidden="true" /> Assigned slots</li>
              <li><span className="slot-change-swatch slot-change-swatch-requested" aria-hidden="true" /> Original slot</li>
              <li><span className="slot-change-swatch slot-change-swatch-replacement" aria-hidden="true" /> Replacement slot</li>
            </ul>
            <WeeklyGrid boxes={comparisonBoxes(request, chosen, data.schedule)} caption={`Weekly schedule for ${request.student.fullName}'s slot-change request`} />
            <p>Preference note: {request.note || 'Not available'}</p>
            {alternatives.length === 0 ? (
              <>
                <h3>Available alternatives</h3>
                <p><strong>No alternative slots</strong></p>
                <p className="muted">There are no other published slots for this component.</p>
              </>
            ) : (
              <fieldset className="slot-change-options">
                <legend>Available alternatives</legend>
                {alternatives.map((slot) => {
                  const blocked = slot.remainingCapacity < 1 || slot.clashes.length > 0;
                  return (
                    <label key={slot.id} className={`slot-change-option${blocked ? ' slot-change-option-blocked' : ''}`}>
                      <input
                        type="radio"
                        name="replacement-slot"
                        value={slot.id}
                        checked={replacementSlotId === slot.id}
                        disabled={!selectable(slot)}
                        onChange={() => setReplacementSlotId(slot.id)}
                      />
                      <span>
                        <strong><span className="course-code">{slot.course?.code ?? 'Not available'}</span> {slot.type} {slot.groupNumber}</strong>
                        <span className="muted">{slot.sessions.map(sessionText).join('; ')}</span>
                        <span>{slot.remainingCapacity > 0 ? `${slot.remainingCapacity} seats remaining` : 'No seats remaining'}</span>
                        {slot.clashes.length > 0
                          ? <ul className="slot-change-request-clashes">{slot.clashes.map((clash) => <li key={clash}>Timetable clash with {clash}</li>)}</ul>
                          : <span>No timetable clash</span>}
                      </span>
                    </label>
                  );
                })}
              </fieldset>
            )}
            {request.status === 'Pending' && data.canApprove && alternatives.some(selectable) && (
              <button type="button" className="button button-primary slot-change-approve" disabled={!selectable(chosen)} onClick={() => openDecision('Approved')}>
                <CircleCheck size={16} aria-hidden="true" />Approve request
              </button>
            )}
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
        <div className="slot-change-request-field">
          <label htmlFor="staff-response-note">Response note (optional)</label>
          <textarea id="staff-response-note" maxLength={500} value={responseNote} onChange={(event) => setResponseNote(event.target.value)} />
        </div>
        {decision === 'Approved' ? (
          <dl className="slot-change-confirm">
            <div>
              <dt>Original slot</dt>
              <dd><SlotLines slot={request?.currentSlot} /></dd>
            </div>
            <div>
              <dt>Replacement slot</dt>
              <dd><SlotLines slot={chosen} /></dd>
            </div>
          </dl>
        ) : <p>The student will be notified.</p>}
        <p>This decision cannot be changed.</p>
      </ConfirmationDialog>
    </section>
  );
}
