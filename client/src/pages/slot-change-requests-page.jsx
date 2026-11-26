import { useState } from 'react';
import { Send, Undo2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { NoteField } from '../components/note-field.jsx';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import UnsavedChangesGuard from '../components/unsaved-changes-guard.jsx';
import { WeeklyGrid } from '../components/weekly-grid.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { createSlotChangeRequest, getMySlotChangeRequests, withdrawSlotChangeRequest } from '../services/slot-change-request-service.js';
import { getMySchedule } from '../services/schedule-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/schedule.css';
import '../styles/slot-change-requests.css';

const sessionText = (session) => `${session.day}, ${session.startTime}–${session.endTime}, room ${session.room}`;

function slotIdFor(entry, courses) {
  const course = courses.find((item) => item.code === entry.code);
  return course?.groups.find((group) => group.type === entry.type && group.groupNumber === entry.groupNumber)?.slotId ?? null;
}

function groupFor(slotId, courses) {
  for (const course of courses) {
    const group = course.groups.find((item) => item.slotId === slotId);
    if (group) return { course, group };
  }
  return null;
}

export default function SlotChangeRequestsPage() {
  const { user } = useAuth();
  const scheduleResource = useResource(getMySchedule, []);
  const requestsResource = useResource(getMySlotChangeRequests, []);
  const [currentSlotId, setCurrentSlotId] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [withdrawTarget, setWithdrawTarget] = useState(null);

  const schedule = scheduleResource.data;
  const ready = schedule?.status === 'Ready for Student Review';
  const canRequest = ready && schedule.canRequestSlotChange !== false;
  const courses = schedule?.courses ?? [];
  const chosen = groupFor(currentSlotId, courses);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting || !currentSlotId || !canRequest) return;
    setFormError('');
    setSubmitting(true);
    try {
      await createSlotChangeRequest(user, { currentSlotId, note });
      setCurrentSlotId('');
      setNote('');
      setMessage('Your slot-change request was submitted. Your Advisor or Coordinator can review it next.');
      requestsResource.retry();
    } catch (error) {
      setFormError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmWithdrawal() {
    await withdrawSlotChangeRequest(user, withdrawTarget.id);
    setWithdrawTarget(null);
    setMessage('Your slot-change request was withdrawn. You can submit another request while your schedule is ready for review and before the advising deadline.');
    requestsResource.retry();
  }

  return (
    <section className="page-stack slot-change-page" aria-label="Slot-change requests">
      <PageHeading
        eyebrow="Requests"
        title="Slot-change requests"
        description="Request a different lecture, tutorial or lab group before the advising deadline. Your advisor or coordinator reviews the request and chooses the replacement."
        backTo="/my-requests"
        backLabel="Back to my requests"
        actions={<Link className="button button-secondary" to="/schedule">View my schedule</Link>}
      />
      <UnsavedChangesGuard dirty={note !== ''} busy={submitting} />
      {message && <div className="notice" role="status">{message}</div>}
      <WeekPanel
        resource={scheduleResource}
        ready={ready}
        canRequest={canRequest}
        currentSlotId={currentSlotId}
        onSelect={(slotId) => {
          if (!submitting) { setCurrentSlotId((selected) => selected === slotId ? '' : slotId); setFormError(''); }
        }}
        chosen={chosen}
        note={note}
        onNote={setNote}
        formError={formError}
        submitting={submitting}
        onSubmit={handleSubmit}
      />
      <ResourceState status={requestsResource.status} error={requestsResource.error} onRetry={requestsResource.retry}>
        {requestsResource.data && (
          <section className="panel">
            <div className="panel-header"><h2>Your requests</h2></div>
            {requestsResource.data.items.length === 0 ? (
              <>
                <p><strong>No slot-change requests yet</strong></p>
                <p className="muted">Requests appear here after you submit one.</p>
              </>
            ) : (
              <ul className="slot-change-request-list" aria-label="Your slot-change requests">
                {requestsResource.data.items.map((item) => (
                  <li key={item.id}>
                    <article className="slot-change-request-card">
                      <header>
                        <h3>
                          <span className="course-code">{item.currentSlot?.course?.code ?? 'Not available'}</span>
                          {' '}{item.currentSlot ? `${item.currentSlot.type} ${item.currentSlot.groupNumber}` : ''}
                        </h3>
                        <StatusBadge status={item.status} />
                      </header>
                      {item.currentSlot?.sessions?.length > 0 && (
                        <ul>{item.currentSlot.sessions.map((session) => <li key={`${session.day}-${session.startTime}`}>{sessionText(session)}</li>)}</ul>
                      )}
                      <p>Preference note: {item.note || 'Not available'}</p>
                      {item.replacementSlot && <p>Approved replacement slot: {`${item.replacementSlot.type} ${item.replacementSlot.groupNumber}, ${item.replacementSlot.sessions.map(sessionText).join('; ')}`}</p>}
                      {item.responseNote && <p>Response note: {item.responseNote}</p>}
                      <p>Submitted <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time></p>
                      {item.status === 'Pending' && (
                        <button type="button" className="button button-quiet" aria-label={`Withdraw request for ${item.currentSlot?.course?.code ?? 'course'}`} onClick={() => setWithdrawTarget(item)}>
                          <Undo2 size={15} aria-hidden="true" />Withdraw
                        </button>
                      )}
                    </article>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </ResourceState>
      <ConfirmationDialog
        open={Boolean(withdrawTarget)}
        title="Withdraw this request?"
        confirmLabel="Withdraw request"
        tone="danger"
        onCancel={() => setWithdrawTarget(null)}
        onConfirm={confirmWithdrawal}
      >
        <p>This request will be marked Withdrawn and cannot be reopened.</p>
      </ConfirmationDialog>
    </section>
  );
}

function WeekPanel({ resource, ready, canRequest, currentSlotId, onSelect, chosen, note, onNote, formError, submitting, onSubmit }) {
  if (resource.status === 'loading') return <ResourceState status="loading" />;
  if (resource.status === 'error') {
    return (
      <section className="panel">
        <h2>Weekly schedule</h2>
        <p className="notice">{resource.error?.message || 'Your schedule could not be loaded.'}</p>
      </section>
    );
  }

  const schedule = resource.data;
  const boxes = (schedule.calendar ?? []).map((entry) => {
    const slotId = slotIdFor(entry, schedule.courses ?? []);
    const selected = slotId && slotId === currentSlotId;
    return {
      key: `${entry.code}-${entry.type}-${entry.groupNumber}-${entry.day}-${entry.startTime}`,
      day: entry.day,
      startTime: entry.startTime,
      group: `${entry.type} ${entry.groupNumber}`,
      course: entry.code,
      room: entry.room,
      state: selected ? 'selected' : entry.type.toLowerCase(),
      onClick: canRequest && slotId ? () => onSelect(slotId) : undefined,
    };
  });

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>{canRequest ? 'Choose a slot to change' : 'Weekly schedule'}</h2>
          <p className="muted">{canRequest
            ? 'Select a class below, add an optional preference, then submit your request. Select the same class again to clear it.'
            : ready ? 'The advising deadline has passed. You can still see earlier requests below.'
              : 'You can request a slot change only while your schedule is Ready for Student Review.'}</p>
        </div>
      </div>
      {boxes.length > 0 && <WeeklyGrid boxes={boxes} caption="Your weekly schedule" />}
      {canRequest && chosen && (
        <form className="slot-change-request-form" onSubmit={onSubmit} noValidate>
          {formError && <div className="form-error" role="alert">{formError}</div>}
          <p>
            Original slot: <span className="course-code">{chosen.course.code}</span> {chosen.group.type} {chosen.group.groupNumber}{chosen.group.sessions?.length > 0 ? `, ${chosen.group.sessions.map(sessionText).join('; ')}` : ''}.
          </p>
          <NoteField
            id="preference-note"
            label="Preference note (optional)"
            placeholder="For example, a preferred day or group."
            value={note}
            disabled={submitting}
            onChange={(event) => onNote(event.target.value)}
          />
          <button className="button button-primary" type="submit" disabled={submitting || !currentSlotId}>
            <Send size={16} aria-hidden="true" />
            {submitting ? 'Submitting...' : 'Submit request'}
          </button>
        </form>
      )}
    </section>
  );
}
