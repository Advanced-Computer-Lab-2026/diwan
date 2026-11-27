import { useState } from 'react';
import { CalendarCheck, CircleAlert, CircleCheck, Info, RotateCcw } from 'lucide-react';
import { NoteField } from './note-field.jsx';
import { Badge } from './badge.jsx';
import ConfirmationDialog from './confirmation-dialog.jsx';
import { DataTable } from './data-table.jsx';
import { StatusBadge } from './status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getScheduleLifecycle, markScheduleReady, processSchedule, reopenSchedule } from '../services/advising-schedule-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/schedule-lifecycle.css';

const STEPS = ['Draft', 'Ready for Student Review', 'Processed'];

const ACTIONS = {
  ready: {
    title: 'Mark this schedule ready for student review?',
    confirmLabel: 'Mark ready for review',
    tone: 'primary',
    body: 'The student will be able to view the completed schedule (read only) and request a slot change before it is processed. You cannot change the courses or groups while it is ready for review.',
    success: 'The schedule is ready for student review. The student has been notified and can now see it.',
  },
  process: {
    title: 'Process this schedule?',
    confirmLabel: 'Process schedule',
    tone: 'primary',
    body: 'Processing finalizes the schedule. The student can then view and download it, but can no longer request a slot change. To change it later, you have to reopen it with a reason.',
    success: 'The schedule is processed. The student has been notified and can download it.',
  },
  reopen: {
    title: 'Reopen this processed schedule?',
    confirmLabel: 'Reopen schedule',
    tone: 'danger',
    body: 'The schedule goes back to Draft and is hidden from the student until it is completed, validated and marked ready for review again. The reason is kept in the history and sent to the student.',
    success: 'The schedule was reopened and is a draft again. It is hidden from the student until you mark it ready for review.',
  },
};

const HISTORY_COLUMNS = [
  { key: 'reopenedAt', label: 'Reopened', render: (row) => <time dateTime={row.reopenedAt}>{formatDateTime(row.reopenedAt)}</time> },
  { key: 'reopenedBy', label: 'By' },
  { key: 'reason', label: 'Reason' },
];

// Req 79-82: validation issues and the Draft -> Ready for Student Review -> Processed steps of an advising schedule.
// onChanged(message) lets the page show the result and reload its own data after an action.
// `step` shows a step number before the title, for a page that lays out its steps in order
export default function ScheduleLifecyclePanel({ studentId, onChanged, step }) {
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(getScheduleLifecycle, [studentId]);
  const [action, setAction] = useState(null);
  const [reason, setReason] = useState('');
  const lifecycle = data?.lifecycle;

  async function confirm() {
    try {
      if (action === 'ready') await markScheduleReady(user, studentId);
      if (action === 'process') await processSchedule(user, studentId);
      if (action === 'reopen') {
        if (reason.trim().length < 5) throw new Error('Write a reason of at least 5 characters.');
        await reopenSchedule(user, studentId, reason.trim());
      }
    } catch (failure) {
      // Something changed meanwhile: show the latest issues behind the dialog
      if (failure.status === 409) retry();
      throw failure;
    }
    const success = ACTIONS[action].success;
    setAction(null);
    setReason('');
    retry();
    onChanged?.(success);
  }

  function open(next) {
    setReason('');
    setAction(next);
  }

  return (
    <section className="panel" aria-labelledby="schedule-lifecycle">
      <div className="panel-header">
        <h2 id="schedule-lifecycle">{step && <span className="schedule-step-number" aria-hidden="true">{step}</span>}Validation and processing</h2>
        {lifecycle && <StatusBadge status={lifecycle.status} />}
      </div>
      {/* Plain messages instead of ResourceState, which would put a panel inside this panel */}
      {status === 'loading' && <p className="muted" role="status">Checking the schedule...</p>}
      {status === 'error' && (
        <div className="form-error" role="alert">
          {error?.message || 'The validation could not be loaded.'}{' '}
          <button type="button" className="button button-quiet" onClick={retry}>Try again</button>
        </div>
      )}
      {status === 'success' && lifecycle && (
        <>
          <ol className="schedule-lifecycle-steps" aria-label="Schedule steps">
            {STEPS.map((step, index) => {
              const current = STEPS.indexOf(lifecycle.status);
              const state = index < current ? 'done' : index === current ? 'current' : 'next';
              return (
                <li key={step} className={`schedule-lifecycle-step schedule-lifecycle-step-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
                  <span className="schedule-lifecycle-step-number">{index + 1}</span>{step}
                </li>
              );
            })}
          </ol>

          <Issues lifecycle={lifecycle} onRefresh={retry} />

          {lifecycle.status === 'Ready for Student Review' && lifecycle.processBlockers.length > 0 && (
            <div className="notice notice-warning schedule-lifecycle-notice" role="status">
              <strong>Processing is blocked until these are resolved:</strong>
              <ul>{lifecycle.processBlockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>
            </div>
          )}

          <div className="schedule-lifecycle-actions">
            <p className="muted">{nextStepText(lifecycle)}</p>
            {lifecycle.status === 'Draft' && (
              <button type="button" className="button button-primary" disabled={!lifecycle.canMarkReady} onClick={() => open('ready')}>
                <CircleCheck size={16} aria-hidden="true" />Mark ready for review
              </button>
            )}
            {lifecycle.status === 'Ready for Student Review' && (
              <button type="button" className="button button-primary" disabled={!lifecycle.canProcess} onClick={() => open('process')}>
                <CalendarCheck size={16} aria-hidden="true" />Process schedule
              </button>
            )}
            {lifecycle.canReopen && (
              <button type="button" className="button button-secondary" onClick={() => open('reopen')}>
                <RotateCcw size={16} aria-hidden="true" />Reopen schedule
              </button>
            )}
          </div>

          {lifecycle.reopenHistory.length > 0 && (
            <>
              <h3 className="schedule-lifecycle-subtitle">Reopen history</h3>
              <DataTable caption="Reopen history" columns={HISTORY_COLUMNS} rows={lifecycle.reopenHistory.map((row, index) => ({ ...row, id: `${row.reopenedAt}-${index}` }))} />
            </>
          )}
        </>
      )}
      <ConfirmationDialog
        open={Boolean(action)}
        title={action ? ACTIONS[action].title : ''}
        confirmLabel={action ? ACTIONS[action].confirmLabel : ''}
        tone={action ? ACTIONS[action].tone : 'primary'}
        onCancel={() => setAction(null)}
        onConfirm={confirm}
      >
        <p>{action && ACTIONS[action].body}</p>
        {action === 'reopen' && (
          <NoteField
            id="reopen-reason"
            label="Reason for reopening (required)"
            placeholder="For example, the lab group moved to a different day."
            hint="At least 5 characters."
            required
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        )}
      </ConfirmationDialog>
    </section>
  );
}

function nextStepText(lifecycle) {
  if (lifecycle.status === 'Draft') {
    return lifecycle.canMarkReady
      ? 'The draft is complete and valid. Marking it ready lets the student review it.'
      : 'Fix the blocking issues above, then mark the schedule ready for review.';
  }
  if (lifecycle.status === 'Ready for Student Review') {
    if (lifecycle.canProcess) return 'The student can review it now. Process it when everything is settled.';
    // Req 81: something changed after it was marked ready (for example, an offering was unpublished)
    if (lifecycle.blockingCount > 0) return 'Blocking issues appeared after the schedule was marked ready. It cannot be processed until they are fixed.';
    return 'The schedule can be processed once the items above are resolved.';
  }
  return 'The schedule is final. Reopen it only if it needs to change.';
}

// Req 79: every issue, blocking ones first, grouped by what they are about
function Issues({ lifecycle, onRefresh }) {
  const blocking = lifecycle.issues.filter((issue) => issue.blocking);
  const notes = lifecycle.issues.filter((issue) => !issue.blocking);
  if (lifecycle.issues.length === 0) {
    return (
      <p className="schedule-lifecycle-valid">
        <CircleCheck size={16} aria-hidden="true" />No validation issues: every course has its groups, with no clashes, capacity or credit-hour problems.
      </p>
    );
  }
  return (
    <div className="schedule-lifecycle-issues">
      <div className="schedule-lifecycle-issues-header">
        <h3 className="schedule-lifecycle-subtitle">
          {blocking.length > 0 ? `${blocking.length} blocking ${blocking.length === 1 ? 'issue' : 'issues'}` : 'No blocking issues'}
          {notes.length > 0 && `, ${notes.length} ${notes.length === 1 ? 'note' : 'notes'}`}
        </h3>
        <button type="button" className="button button-quiet" onClick={onRefresh}>Check again</button>
      </div>
      <ul className="schedule-lifecycle-issue-list">
        {[...blocking, ...notes].map((issue) => (
          <li key={`${issue.category}-${issue.message}`} className={issue.blocking ? 'schedule-lifecycle-issue-blocking' : 'schedule-lifecycle-issue-note'}>
            {issue.blocking ? <CircleAlert size={15} aria-hidden="true" /> : <Info size={15} aria-hidden="true" />}
            <Badge tone={issue.blocking ? 'warning' : 'neutral'}>{issue.category}</Badge>
            <span>{issue.message}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
