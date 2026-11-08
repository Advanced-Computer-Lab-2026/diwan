import { useState } from 'react';
import { Send } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { createSlotChangeRequest } from '../services/slot-change-request-service.js';
import { getMySchedule } from '../services/schedule-service.js';
import '../styles/catalogue.css';
import '../styles/slot-change-requests.css';

export default function SlotChangeRequestFormPage() {
  const { user } = useAuth();
  const { data: schedule, status, error, retry } = useResource(getMySchedule, []);
  const [currentSlotId, setCurrentSlotId] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const groups = (schedule?.courses ?? []).flatMap((course) =>
    course.groups.map((group) => ({
      id: group.slotId,
      label: `${course.code} — ${group.type} ${group.groupNumber}`,
    })),
  );

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting || !currentSlotId) return;

    setFormError('');
    setSubmitting(true);
    try {
      await createSlotChangeRequest(user, { currentSlotId, note });
      setSuccess('Your slot-change request was submitted. Your Advisor or Coordinator can review it next.');
    } catch (submitError) {
      setFormError(submitError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="page-stack" aria-label="Request a slot change">
      <PageHeading
        eyebrow="Requests"
        title="Request a slot change"
        description="Choose one assigned group and optionally share a preferred group or day. Requests must be submitted before the advising deadline."
        backTo="/schedule"
        backLabel="Back to my schedule"
      />

      {success && <div className="notice" role="status">{success}</div>}

      <ResourceState status={status} error={error} onRetry={retry}>
        {schedule && (
          <form className="panel course-form" onSubmit={handleSubmit} noValidate>
            {formError && <div className="form-error" role="alert">{formError}</div>}

            {schedule.status !== 'Ready for Student Review' ? (
              <p className="notice">A slot change can be requested only while your schedule is ready for review.</p>
            ) : (
              <>
                <div className="course-grid">
                  <div className="slot-change-request-field">
                    <label htmlFor="current-slot">Assigned course slot</label>
                    <select
                      id="current-slot"
                      value={currentSlotId}
                      onChange={(event) => setCurrentSlotId(event.target.value)}
                      required
                      disabled={submitting || Boolean(success)}
                    >
                      <option value="">Choose a slot</option>
                      {groups.map((group) => (
                        <option key={group.id} value={group.id}>{group.label}</option>
                      ))}
                    </select>
                  </div>

                  <div className="slot-change-request-field">
                    <label htmlFor="preference-note">Preference note (optional)</label>
                    <textarea
                      id="preference-note"
                      value={note}
                      maxLength={500}
                      onChange={(event) => setNote(event.target.value)}
                      disabled={submitting || Boolean(success)}
                    />
                  </div>
                </div>

                <div className="course-form-actions">
                  <Link className="button button-secondary" to="/schedule">Cancel</Link>
                  <button
                    className="button button-primary"
                    type="submit"
                    disabled={submitting || Boolean(success) || !currentSlotId}
                  >
                    <Send size={16} aria-hidden="true" />
                    {submitting ? 'Submitting...' : 'Submit request'}
                  </button>
                </div>
              </>
            )}
          </form>
        )}
      </ResourceState>
    </section>
  );
}
