import { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { NoteField } from '../components/note-field.jsx';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { useBackLink } from '../hooks/use-back-link.js';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import UnsavedChangesGuard from '../components/unsaved-changes-guard.jsx';
import { useResource } from '../hooks/use-resource.js';
import { createExitExamRequest, getExitExamOptions } from '../services/exit-exam-service.js';
import { formatCreditHours, formatDateTime } from '../utils/format.js';
import '../styles/catalogue.css';
import '../styles/exit-exam-requests.css';

const MIN_REASON = 10;

// /students/:studentId/exit-exam-requests/new (req 108)
export default function ExitExamRequestFormPage() {
  const { studentId } = useParams();
  const { data, status, error, retry } = useResource(getExitExamOptions, [studentId]);
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  // Hide the error message after 5 seconds
  useEffect(() => {
    if (!formError) return undefined;
    const timer = setTimeout(() => setFormError(null), 5000);
    return () => clearTimeout(timer);
  }, [formError]);

  const options = data?.options;
  const { backTo, backLabel } = useBackLink(`/students/${encodeURIComponent(studentId)}`, 'Back to student');
  const latest = options?.latestRequest;
  // Req 109: a new request is allowed when there is none yet or the last one was rejected
  const canRequest = !latest || latest.status === 'Rejected';

  // Step 1: the button only checks the form and opens the dialog
  function handleSubmit(event) {
    event.preventDefault();
    if (reason.trim().length < MIN_REASON) {
      setFormError(`Explain the reason in at least ${MIN_REASON} characters.`);
      return;
    }
    setFormError(null);
    setConfirming(true);
  }

  // Step 2: "Send request" inside the dialog really sends it
  async function send() {
    setSubmitting(true);
    try {
      await createExitExamRequest(null, { studentId, courseId: options.course.id, reason: reason.trim() });
      setConfirming(false);
      setReason('');
      setSent(true);
      retry(); // reload, so the page now shows the pending request
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="page-stack" aria-label="Request an exit exam">
      <UnsavedChangesGuard dirty={reason !== ''} busy={submitting} />
      <PageHeading
        eyebrow="Requests"
        title={options ? `Request an exit exam for ${options.student.fullName}` : 'Request an exit exam'}
        description="Only for a student with exactly one remaining failed course that cannot be repeated before graduation."
        backTo={backTo}
        backLabel={backLabel}
      />
      <ResourceState status={status} error={error} onRetry={retry}>
        {latest && (
          <section className="panel">
            <div className="panel-header"><h2>{latest.course.code}: exit exam {latest.status === 'Pending' ? 'requested' : latest.status.toLowerCase()}</h2><StatusBadge status={latest.status} /></div>
            {sent && <p className="notice" role="status">The exit-exam request was sent to the Coordinator.</p>}
            <p>{latest.reason}</p>
            <p className="muted">Submitted <time dateTime={latest.createdAt}>{formatDateTime(latest.createdAt)}</time> by {latest.requestedBy}.{latest.status === 'Pending' && " Waiting for the Coordinator's decision."}</p>
            {latest.responseNote && <p><strong>Coordinator&apos;s note ({latest.decidedBy}):</strong> {latest.responseNote}</p>}
          </section>
        )}
        {options && canRequest && (
          <form className="panel course-form" onSubmit={handleSubmit} noValidate>
            {options.blockingReason && <div className="form-error" role="alert">{options.blockingReason}</div>}
            {formError && <div className="form-error" role="alert">{formError}</div>}
            {options.course && (
              <dl className="metric-grid">
                <div><dt className="detail-label">Remaining failed course</dt><dd className="detail-value"><span className="course-code">{options.course.code}</span> {options.course.name}</dd></div>
                <div><dt className="detail-label">Credit hours</dt><dd className="detail-value">{formatCreditHours(options.course.creditHours)}</dd></div>
              </dl>
            )}
            <NoteField
              id="exit-exam-reason"
              label="Why can this course not be placed in the next Winter, Spring or Summer term?"
              hint={`At least ${MIN_REASON} characters.`}
              required
              value={reason}
              disabled={Boolean(options.blockingReason)}
              onChange={(event) => { setFormError(null); setReason(event.target.value); }}
            />
            <div className="course-form-actions">
              <Link className="button button-secondary" to={backTo}>Cancel</Link>
              <button className="button button-primary" type="submit" disabled={Boolean(options.blockingReason) || submitting}>
                <Send size={16} aria-hidden="true" />Send request
              </button>
            </div>
          </form>
        )}
        {options && confirming && (
          <ConfirmationDialog
            open
            title="Send exit-exam request?"
            confirmLabel="Send request"
            tone="primary"
            busy={submitting}
            onCancel={() => setConfirming(false)}
            onConfirm={send}
          >
            <p>{options.student.fullName}: exit exam for <strong>{options.course.code} {options.course.name}</strong>.</p>
            <p>The Coordinator will approve or reject it.</p>
          </ConfirmationDialog>
        )}
      </ResourceState>
    </section>
  );
}