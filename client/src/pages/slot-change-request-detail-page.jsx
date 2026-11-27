import { useState } from 'react';
import { CircleCheck, CircleX, RotateCcw } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { NoteField } from '../components/note-field.jsx';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { WeeklyGrid } from '../components/weekly-grid.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { usePendingWorkBackLink } from '../hooks/use-pending-work-back-link.js';
import { useResource } from '../hooks/use-resource.js';
import { decideSlotChangeRequest, getSlotChangeWorkspace } from '../services/slot-change-request-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/slot-change-requests.css';

const sessionText = (session) => `${session.day}, ${session.startTime}–${session.endTime}, room ${session.room}`;

// Wording review section C: "slot" now means a GUC time slot, so name the group's type instead,
// e.g. "Current tutorial group" (falls back to "group" if the type is unknown)
const groupLabel = (type, prefix = '') => `${prefix ? `${prefix} ` : ''}${type ? `${type.toLowerCase()} ` : ''}group`.replace(/^./, (letter) => letter.toUpperCase());

function SlotLines({ slot }) {
  if (!slot) return 'Not available';
  return (
    <>
      <strong><span className="course-code">{slot.course?.code ?? 'Not available'}</span> {slot.type} {slot.groupNumber}</strong>
      {slot.sessions?.length > 0 && <ul>{slot.sessions.map((session) => <li key={`${session.day}-${session.startTime}`}>{sessionText(session)}</li>)}</ul>}
    </>
  );
}

const sameGroup = (entry, slot) => Boolean(slot) && entry.code === slot.course?.code && entry.type === slot.type && entry.groupNumber === slot.groupNumber;

// Pending: the group to change, plus the replacement being considered.
// Approved: the schedule already holds the new group, so the old group is drawn from the request
// as "Before" and the new one is marked "Now".
function comparisonBoxes(request, chosen, schedule) {
  const current = request.currentSlot;
  const approved = request.status === 'Approved' ? request.replacementSlot : null;
  const calendar = schedule?.calendar ?? (current?.sessions ?? []).map((session) => ({
    day: session.day,
    startTime: session.startTime,
    room: session.room,
    type: current.type,
    groupNumber: current.groupNumber,
    code: current.course?.code,
  }));
  const boxes = calendar.map((entry) => {
    const isCurrent = sameGroup(entry, current);
    const isApproved = sameGroup(entry, approved);
    return {
      key: `${entry.code}-${entry.type}-${entry.groupNumber}-${entry.day}-${entry.startTime}`,
      day: entry.day,
      startTime: entry.startTime,
      // The box already shows "Tutorial 2 · room" below, so a short label keeps it on one line
      group: isApproved ? 'Now' : isCurrent ? (approved ? 'Before' : request.status === 'Pending' ? 'To change' : 'Requested') : `${entry.type} ${entry.groupNumber}`,
      course: entry.code,
      room: isCurrent || isApproved ? `${entry.type} ${entry.groupNumber} · ${entry.room}` : entry.room,
      state: isApproved ? 'replacement' : isCurrent ? 'current' : 'week',
    };
  });
  if (approved && current && !calendar.some((entry) => sameGroup(entry, current))) {
    for (const session of current.sessions ?? []) {
      boxes.push({
        key: `before-${current.id}-${session.day}-${session.startTime}`,
        day: session.day,
        startTime: session.startTime,
        group: 'Before',
        course: current.course?.code,
        room: `${current.type} ${current.groupNumber} · ${session.room}`,
        state: 'current',
      });
    }
  }
  if (chosen) {
    const blocked = chosen.remainingCapacity < 1 || chosen.clashes.length > 0;
    for (const session of chosen.sessions) {
      boxes.push({
        key: `replacement-${chosen.id}-${session.day}-${session.startTime}`,
        day: session.day,
        startTime: session.startTime,
        group: 'Replacement',
        course: chosen.course?.code ?? current?.course?.code,
        room: `${chosen.type} ${chosen.groupNumber} · ${session.room}`,
        state: blocked ? 'clash' : 'replacement',
      });
    }
  }
  return boxes;
}

export default function SlotChangeRequestDetailPage() {
  const pendingWorkBack = usePendingWorkBackLink();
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
  // A group is available when it has a free seat and no timetable clash; only those can be chosen
  const available = (slot) => Boolean(slot?.id && slot.remainingCapacity > 0 && slot.clashes.length === 0);
  const selectable = (slot) => Boolean(data?.canApprove && available(slot));
  const availableGroups = alternatives.filter(available);
  const unavailableGroups = alternatives.filter((slot) => !available(slot));
  // A decided request shows its outcome instead of groups to choose from
  const decided = Boolean(request) && request.status !== 'Pending';
  const type = request?.currentSlot?.type;
  const kind = groupLabel(type).toLowerCase();

  function openDecision(nextDecision) {
    setResponseNote('');
    setDecision(nextDecision);
  }

  async function confirmDecision() {
    if (decision === 'Approved' && !selectable(chosen ?? {})) {
      throw new Error(`Choose a new ${kind} with a free seat and no timetable clash.`);
    }
    await decideSlotChangeRequest(user, requestId, {
      decision,
      ...(decision === 'Approved' ? { replacementSlotId } : {}),
      responseNote,
    });
    setMessage(decision === 'Approved'
      ? 'The request was approved and the student\'s schedule was updated.'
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
        description="Compare the lecture, tutorial or lab group the student wants changed with the other groups: their seats left and any timetable clashes."
        backTo="/slot-change-requests"
        backLabel="Back to slot-change requests" {...pendingWorkBack}
        actions={request?.status === 'Pending' && data.canReject ? (
          <button type="button" className="button button-secondary" onClick={() => openDecision('Rejected')}><CircleX size={16} aria-hidden="true" />Reject request</button>
        ) : null}
      />
      {message && <div className="notice" role="status">{message}</div>}
      {request?.status === 'Pending' && !data?.canReject && (
        <div className="notice notice-warning" role="note">The advising deadline has passed, so this request can no longer be decided.</div>
      )}
      {request?.status === 'Pending' && data?.canReject && !data?.canApprove && (
        <div className="notice notice-warning" role="note">The schedule is no longer ready for review, or the student no longer has this {kind}. You can reject this request but not approve it.</div>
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
                <h2>{decided ? 'Outcome' : `${groupLabel(type)} to change and alternatives`}</h2>
                <p className="muted">{decided
                  ? (request.status === 'Approved' ? `The student's schedule now has the approved replacement ${kind}.` : "The student's schedule was not changed.")
                  : `Select an available ${kind} to see it on the weekly schedule in place of the one the student wants to change. Select it again, or use Show original schedule, to clear it.`}</p>
              </div>
            </div>
            <ul className="slot-change-legend">
              <li><span className="slot-change-swatch slot-change-swatch-week" aria-hidden="true" /> Rest of the schedule (unchanged)</li>
              {request.status === 'Approved' ? <>
                <li><span className="slot-change-swatch slot-change-swatch-requested" aria-hidden="true" /> {groupLabel(type)} before the change</li>
                <li><span className="slot-change-swatch slot-change-swatch-replacement" aria-hidden="true" /> Approved replacement {kind} (now in the schedule)</li>
              </> : <>
                <li><span className="slot-change-swatch slot-change-swatch-requested" aria-hidden="true" /> {groupLabel(type)} {decided ? 'the student asked to change' : "to change (the student's request)"}</li>
                {!decided && <li><span className="slot-change-swatch slot-change-swatch-replacement" aria-hidden="true" /> Selected replacement {kind}</li>}
              </>}
            </ul>
            <WeeklyGrid boxes={comparisonBoxes(request, chosen, data.schedule)} caption={`Weekly schedule for ${request.student.fullName}'s slot-change request`} />
            <p>Preference note: {request.note || 'Not available'}</p>
            {decided ? (
              <section className="slot-change-outcome" aria-labelledby="slot-change-outcome-heading">
                <h3 id="slot-change-outcome-heading">Decision</h3>
                <dl className="slot-change-confirm">
                  <div><dt>Status</dt><dd><StatusBadge status={request.status} /></dd></div>
                  {request.status === 'Approved' ? <>
                    <div><dt>{groupLabel(type)} before</dt><dd><SlotLines slot={request.currentSlot} /></dd></div>
                    <div><dt>Approved replacement {kind}</dt><dd><SlotLines slot={request.replacementSlot} /></dd></div>
                  </> : (
                    <div><dt>Schedule</dt><dd>{request.status === 'Withdrawn' ? 'The student withdrew the request, so no change was made.' : 'The request was rejected, so no change was made.'}</dd></div>
                  )}
                  {request.status !== 'Withdrawn' && <div><dt>Decided</dt><dd>{request.decidedAt ? <time dateTime={request.decidedAt}>{formatDateTime(request.decidedAt)}</time> : 'Not available'}</dd></div>}
                  <div><dt>Response note</dt><dd>{request.responseNote || 'Not available'}</dd></div>
                </dl>
              </section>
            ) : <>
              {chosen && (
                <button type="button" className="button button-secondary slot-change-reset" onClick={() => setReplacementSlotId('')}>
                  <RotateCcw size={16} aria-hidden="true" />Show original schedule
                </button>
              )}
              {availableGroups.length === 0 ? (
                <>
                  <h3>Available alternatives</h3>
                  <p><strong>No available {kind}s</strong></p>
                  <p className="muted">{alternatives.length === 0 ? `There are no other published ${kind}s for this course.` : `Every other ${kind} is full or clashes with the student's timetable.`}</p>
                </>
              ) : (
                <fieldset className="slot-change-options">
                  <legend>Available alternatives</legend>
                  {!data.canApprove && <p className="muted slot-change-options-note">Shown for reference only: no group can be chosen right now (see the note at the top of the page).</p>}
                  {availableGroups.map((slot) => (
                    <label key={slot.id} className={`slot-change-option${selectable(slot) ? '' : ' slot-change-option-disabled'}`}>
                      <input
                        type="radio"
                        name="replacement-slot"
                        value={slot.id}
                        checked={replacementSlotId === slot.id}
                        disabled={!selectable(slot)}
                        onChange={() => setReplacementSlotId(slot.id)}
                        // Selecting the chosen group again clears it and shows the original schedule
                        onClick={() => { if (replacementSlotId === slot.id) setReplacementSlotId(''); }}
                      />
                      <span>
                        <strong><span className="course-code">{slot.course?.code ?? 'Not available'}</span> {slot.type} {slot.groupNumber}</strong>
                        <span className="muted">{slot.sessions.map(sessionText).join('; ')}</span>
                        <span>{slot.remainingCapacity} {slot.remainingCapacity === 1 ? 'seat' : 'seats'} remaining</span>
                        <span>No timetable clash</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              )}
              {unavailableGroups.length > 0 && (
                <section className="slot-change-unavailable" aria-labelledby="slot-change-unavailable-heading">
                  <h3 id="slot-change-unavailable-heading">Unavailable {kind}s</h3>
                  <p className="muted">These cannot be chosen: they are full or clash with the student's timetable.</p>
                  <ul>
                    {unavailableGroups.map((slot) => (
                      <li key={slot.id} className="slot-change-option slot-change-option-blocked" aria-disabled="true">
                        <span>
                          <strong><span className="course-code">{slot.course?.code ?? 'Not available'}</span> {slot.type} {slot.groupNumber}</strong>
                          <span className="muted">{slot.sessions.map(sessionText).join('; ')}</span>
                          <span>{slot.remainingCapacity > 0 ? `${slot.remainingCapacity} ${slot.remainingCapacity === 1 ? 'seat' : 'seats'} remaining` : 'No seats remaining'}</span>
                          {slot.clashes.length > 0
                            ? <ul className="slot-change-request-clashes">{slot.clashes.map((clash) => <li key={clash}>Timetable clash with {clash}</li>)}</ul>
                            : <span>No timetable clash</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>}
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
        <NoteField
          id="staff-response-note"
          label="Response note (optional)"
          placeholder="Add context for the student about this decision."
          value={responseNote}
          onChange={(event) => setResponseNote(event.target.value)}
        />
        {decision === 'Approved' ? (
          <dl className="slot-change-confirm">
            <div>
              <dt>{groupLabel(type)} to change</dt>
              <dd><SlotLines slot={request?.currentSlot} /></dd>
            </div>
            <div>
              <dt>Replacement {kind}</dt>
              <dd><SlotLines slot={chosen} /></dd>
            </div>
          </dl>
        ) : <p>The student will be notified.</p>}
        <p>This decision cannot be changed.</p>
      </ConfirmationDialog>
    </section>
  );
}
