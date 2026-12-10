import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, Send } from 'lucide-react';
import { NoteField } from '../components/note-field.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StarDisplay, StarInput } from '../components/star-rating.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useResource } from '../hooks/use-resource.js';
import { createAdvisingFeedback, getMyAdvisingFeedback, updateAdvisingFeedback } from '../services/advising-feedback-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/advising-feedback.css';

const termName = (term) => `${term.season} ${term.academicYear}`;

// One processed term: rate it, see the saved rating, or change it
function TermRating({ item, onSaved }) {
  const { term, advisor, feedback, canRate, blocker } = item;
  const [editing, setEditing] = useState(!feedback);
  const [rating, setRating] = useState(feedback?.rating ?? null);
  const [comment, setComment] = useState(feedback?.comment ?? '');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const headingId = `advising-feedback-${term.id}`;

  async function handleSubmit(event) {
    event.preventDefault();
    if (!rating) {
      setError('Choose from 1 to 5 stars.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const body = { rating, comment: comment.trim() };
      if (feedback) await updateAdvisingFeedback(null, feedback.id, body);
      else await createAdvisingFeedback(null, { termId: term.id, ...body });
      setEditing(false);
      onSaved(feedback
        ? `Your rating for ${termName(term)} was updated.`
        : `Thank you. Your rating for ${termName(term)} was saved. You can change it while your schedule stays processed.`);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSaving(false);
    }
  }

  function cancelEdit() {
    setRating(feedback.rating);
    setComment(feedback.comment);
    setError(null);
    setEditing(false);
  }

  return (
    <section className="panel" aria-labelledby={headingId}>
      <div className="panel-header">
        <div>
          <p className="eyebrow">{advisor ? `Advisor: ${advisor.fullName}` : 'No advisor'}</p>
          <h2 id={headingId}>{termName(term)}</h2>
        </div>
        <StatusBadge status={item.scheduleStatus} />
      </div>
      {blocker && <div className="notice notice-warning" role="status">{blocker}</div>}
      {feedback && !editing && (
        <dl className="detail-grid">
          <div className="detail-item"><dt className="detail-label">Your rating</dt><dd className="detail-value"><StarDisplay value={feedback.rating} label={`You rated ${feedback.rating} out of 5 stars`} /></dd></div>
          <div className="detail-item"><dt className="detail-label">Last changed</dt><dd className="detail-value"><time dateTime={feedback.updatedAt}>{formatDateTime(feedback.updatedAt)}</time></dd></div>
          <div className="detail-item"><dt className="detail-label">Your comment</dt><dd className="detail-value advising-feedback-comment">{feedback.comment || 'Not available'}</dd></div>
        </dl>
      )}
      {feedback && !editing && canRate && (
        <div className="advising-feedback-actions">
          <button type="button" className="button button-secondary" onClick={() => setEditing(true)}><Pencil size={16} aria-hidden="true" />Edit rating</button>
        </div>
      )}
      {editing && canRate && (
        <form className="advising-feedback-form" onSubmit={handleSubmit} noValidate aria-label={`Rate the advising for ${termName(term)}`}>
          {error && <div className="form-error" role="alert">{error}</div>}
          <StarInput value={rating} onChange={(value) => { setRating(value); setError(null); }} disabled={saving} legend={`How was the advising from ${advisor?.fullName ?? 'your advisor'}?`} />
          <NoteField
            id={`advising-feedback-comment-${term.id}`}
            label="Comment (optional)"
            hint="Your advisor never sees your name. The Coordinator sees ratings without names too."
            value={comment}
            disabled={saving}
            onChange={(event) => setComment(event.target.value)}
          />
          <div className="advising-feedback-actions">
            {feedback && <button type="button" className="button button-secondary" onClick={cancelEdit} disabled={saving}>Cancel</button>}
            <button type="submit" className="button button-primary" disabled={saving}>
              <Send size={16} aria-hidden="true" />{saving ? 'Saving...' : feedback ? 'Update rating' : 'Submit rating'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

// /my-advising-feedback (Sprint 3): rate the advising behind each processed schedule
export default function MyAdvisingFeedbackPage() {
  const { data, status, error, retry } = useResource(getMyAdvisingFeedback, []);
  const [message, setMessage] = useState(null);

  function handleSaved(text) {
    setMessage(text);
    retry();
  }

  return (
    <section className="page-stack" aria-label="Rate my advising">
      <PageHeading
        eyebrow="Advising system"
        title="Rate my advising"
        description="Once your schedule is processed, rate the advising you got from 1 to 5 stars. One rating per term; you can change it while the schedule stays processed."
        backTo="/"
        backLabel="Back to overview"
      />
      {message && <div className="notice" role="status">{message}</div>}
      <ResourceState
        status={status}
        error={error}
        onRetry={retry}
        empty={Boolean(data) && data.items.length === 0}
        emptyTitle="No processed schedule yet"
        emptyDescription="You can rate the advising once your advisor processes your schedule."
      >
        {data?.items.map((item) => <TermRating key={`${item.term.id}:${item.feedback?.updatedAt ?? 'new'}`} item={item} onSaved={handleSaved} />)}
        {data && data.items.length > 0 && <p className="muted"><Link className="inline-link" to="/schedule">Open your weekly schedule</Link></p>}
      </ResourceState>
    </section>
  );
}
