import { useState } from 'react';
import { Send, Undo2 } from 'lucide-react';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { DataTable } from '../components/data-table.jsx';
import { formatMajor, formatMajorChange, MajorComparison } from '../components/major-comparison.jsx';
import { NoteField } from '../components/note-field.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useResource } from '../hooks/use-resource.js';
import { createMajorChangeRequest, getMyMajorChangeRequests, withdrawMajorChangeRequest } from '../services/major-change-request-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/major-change-requests.css';

const MIN_REASON = 10;

// What each status means for the student
const STATUS_MEANING = {
  Pending: 'Waiting for the Coordinator to decide.',
  Approved: 'Your major was changed.',
  Rejected: 'Your major stays the same.',
  Withdrawn: 'You withdrew this request.',
};

// /my-major-change-requests (Sprint 3): compare majors, ask to switch or declare one, follow requests
export default function MyMajorChangeRequestsPage() {
  const { data, status, error, retry } = useResource(getMyMajorChangeRequests, []);
  const [chosen, setChosen] = useState('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [withdrawing, setWithdrawing] = useState(null);
  const [message, setMessage] = useState(null);

  const options = data?.options;
  const items = data?.items ?? [];
  const pending = items.find((item) => item.status === 'Pending');
  const targets = options?.targets ?? [];
  const target = targets.find(({ major }) => major === chosen) ?? targets[0];
  const declaring = options && !options.student.major;

  function handleSubmit(event) {
    event.preventDefault();
    setMessage(null);
    if (reason.trim().length < MIN_REASON) {
      setFormError(`Explain why you want this major in at least ${MIN_REASON} characters.`);
      return;
    }
    setFormError(null);
    setConfirming(true);
  }

  async function confirmSend() {
    await createMajorChangeRequest(null, { toMajor: target.major, reason: reason.trim() });
    setConfirming(false);
    setReason('');
    setMessage('Your request was sent. The Coordinator will review it, and you will be notified of the decision.');
    retry();
  }

  async function confirmWithdraw() {
    await withdrawMajorChangeRequest(null, withdrawing.id);
    setWithdrawing(null);
    setMessage('Your request was withdrawn. You can send a new one at any time.');
    retry();
  }

  const columns = [
    { key: 'change', label: 'Change', render: (row) => formatMajorChange(row) },
    { key: 'status', label: 'Status', render: (row) => <><StatusBadge status={row.status} /><div className="muted">{STATUS_MEANING[row.status]}</div></> },
    { key: 'reason', label: 'Your reason', render: (row) => row.reason },
    { key: 'responseNote', label: 'Coordinator response', render: (row) => row.responseNote || 'Not available' },
    { key: 'createdAt', label: 'Submitted', render: (row) => <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time> },
    {
      key: 'actions',
      label: <span className="sr-only">Actions</span>,
      render: (row) => row.status === 'Pending' && (
        <button type="button" className="button button-quiet" onClick={() => { setMessage(null); setWithdrawing(row); }}>
          <Undo2 size={15} aria-hidden="true" />Withdraw request
        </button>
      ),
    },
  ];

  return (
    <section className="page-stack" aria-label="Change major">
      <PageHeading
        eyebrow="Academic"
        title="Change major"
        description="Compare CS and DMET, then ask the Coordinator to change your major. Switching is possible up to semester 6."
        backTo="/"
        backLabel="Back to overview"
      />
      {message && <div className="notice" role="status">{message}</div>}
      <ResourceState status={status} error={error} onRetry={retry}>
        {options && (
          <>
            <section className="panel">
              <h2>Your major</h2>
              <dl className="metric-grid">
                <div><dt className="detail-label">Current major</dt><dd className="detail-value">{formatMajor(options.student.major)}</dd></div>
                <div><dt className="detail-label">Semester</dt><dd className="detail-value">{options.student.currentSemester}</dd></div>
                <div><dt className="detail-label">Student type</dt><dd className="detail-value">{options.student.studentType}</dd></div>
              </dl>
            </section>

            {pending ? (
              <div className="notice" role="status">
                You have a pending request: {formatMajorChange(pending)}. Withdraw it below if you want to change it.
              </div>
            ) : target && (
              <form className="panel" onSubmit={handleSubmit} noValidate>
                <h2>{declaring ? 'Declare a major' : `Switch to ${target.major}`}</h2>
                {targets.length > 1 && (
                  <div className="major-change-choice">
                    <label htmlFor="major-change-target">Major to compare</label>
                    <select id="major-change-target" value={target.major} onChange={(event) => { setChosen(event.target.value); setFormError(null); }}>
                      {targets.map(({ major }) => <option key={major} value={major}>{major}</option>)}
                    </select>
                  </div>
                )}
                {target.blocker && <div className="form-error" role="alert">{target.blocker}</div>}
                {!target.blocker && !declaring && (
                  <div className="notice notice-warning">
                    If the switch is approved, you become an advising student with the transfer reason, and a coordinator assigns you an advisor.
                  </div>
                )}
                {!target.blocker && options.hasScheduleThisTerm && (
                  <div className="notice notice-warning">
                    You already have a schedule this term, so the Coordinator can only approve the change after the term ends.
                  </div>
                )}
                <MajorComparison comparison={target.comparison} />
                {!target.blocker && (
                  <>
                    {formError && <div className="form-error" role="alert">{formError}</div>}
                    <NoteField
                      id="major-change-reason"
                      label={`Why do you want ${target.major}?`}
                      hint={`At least ${MIN_REASON} characters. The Coordinator reads this before deciding.`}
                      required
                      value={reason}
                      onChange={(event) => { setFormError(null); setReason(event.target.value); }}
                    />
                    <div className="major-change-actions">
                      <button className="button button-primary" type="submit"><Send size={16} aria-hidden="true" />Send request</button>
                    </div>
                  </>
                )}
              </form>
            )}

            <section className="panel">
              <h2>Your requests</h2>
              <DataTable caption="Your major-change requests" columns={columns} rows={items} emptyTitle="No major-change requests yet" emptyDescription="Your requests appear here after you send one." />
            </section>
          </>
        )}
      </ResourceState>
      {confirming && target && (
        <ConfirmationDialog
          open
          title={declaring ? `Ask to declare ${target.major}?` : `Ask to switch to ${target.major}?`}
          confirmLabel="Send request"
          tone="primary"
          onCancel={() => setConfirming(false)}
          onConfirm={confirmSend}
        >
          <p>
            The Coordinator will review your request. {declaring
              ? `If it is approved, ${target.major} becomes your major.`
              : `If it is approved, your major becomes ${target.major} and you become an advising student.`} You can withdraw it while it is pending.
          </p>
        </ConfirmationDialog>
      )}
      {withdrawing && (
        <ConfirmationDialog
          open
          title="Withdraw this request?"
          confirmLabel="Withdraw request"
          tone="danger"
          onCancel={() => setWithdrawing(null)}
          onConfirm={confirmWithdraw}
        >
          <p>Your request ({formatMajorChange(withdrawing)}) will be withdrawn and the Coordinator will not decide it. This cannot be undone, but you can send a new request.</p>
        </ConfirmationDialog>
      )}
    </section>
  );
}
