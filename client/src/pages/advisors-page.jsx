import { useCallback, useEffect, useState } from 'react';
import { Mail, UserMinus, UserPlus } from 'lucide-react';
import { Badge } from '../components/badge.jsx';
import { DataTable } from '../components/data-table.jsx';
import { DatabaseSignIn } from '../components/database-sign-in.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { addAdvisor, listAdvisors, lookupAdvisor, removeAdvisor } from '../services/advisor-service.js';
import '../styles/advisors.css';

const STAFF_EMAIL_PATTERN = /^[^\s@]+@guc\.edu\.eg$/i;
const LOOKUP_DELAY_MS = 400;

// Req 11: the advisor's full name is displayed as soon as a valid GUC email is entered.
function AddAdvisorForm({ onAdded }) {
  const [email, setEmail] = useState('');
  const [lookup, setLookup] = useState({ status: 'idle' });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const trimmedEmail = email.trim().toLowerCase();
  const isValidEmail = STAFF_EMAIL_PATTERN.test(trimmedEmail);

  useEffect(() => {
    if (!isValidEmail) return undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      setLookup({ status: 'checking' });
      lookupAdvisor(trimmedEmail)
        .then(({ advisor }) => !cancelled && setLookup({ status: 'found', advisor }))
        .catch((error) => !cancelled && setLookup({ status: 'error', message: error.message }));
    }, LOOKUP_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmedEmail, isValidEmail]);

  const advisor = isValidEmail && lookup.status === 'found' ? lookup.advisor : null;
  const canAdd = Boolean(advisor && advisor.isActive && !advisor.inAdvisingSystem) && !submitting;

  function handleEmailChange(event) {
    setEmail(event.target.value);
    setLookup({ status: 'idle' });
    setSubmitError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canAdd) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const { advisor: added, emailSent } = await addAdvisor(trimmedEmail);
      setEmail('');
      setLookup({ status: 'idle' });
      onAdded(added, emailSent);
    } catch (error) {
      setSubmitError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="advisor-form" onSubmit={handleSubmit} noValidate>
      <div className="advisor-form-row">
        <div className="advisor-form-field">
          <label htmlFor="advisor-email">Advisor GUC email</label>
          <div className="input-with-icon">
            <Mail size={17} aria-hidden="true" />
            <input
              id="advisor-email"
              type="email"
              value={email}
              onChange={handleEmailChange}
              placeholder="name@guc.edu.eg"
              autoComplete="off"
              aria-describedby="advisor-email-status"
            />
          </div>
        </div>
        <button className="button button-primary" type="submit" disabled={!canAdd}>
          <UserPlus size={16} aria-hidden="true" />
          {submitting ? 'Adding...' : 'Add advisor'}
        </button>
      </div>

      <div id="advisor-email-status" aria-live="polite">
        {email.trim() && !isValidEmail && <p className="muted">Advisor emails end in @guc.edu.eg.</p>}
        {isValidEmail && lookup.status === 'checking' && <p className="muted">Looking up advisor...</p>}
        {isValidEmail && lookup.status === 'error' && <p className="form-error">{lookup.message}</p>}
        {advisor && (
          <div className={`notice ${advisor.isActive && !advisor.inAdvisingSystem ? '' : 'notice-warning'}`}>
            <strong>{advisor.fullName}</strong> ({advisor.email})
            {!advisor.isActive && ' has a deactivated account and cannot be added.'}
            {advisor.isActive && advisor.inAdvisingSystem && ' is already in the advising system.'}
          </div>
        )}
        {submitError && <p className="form-error">{submitError}</p>}
      </div>
    </form>
  );
}

// Req 13: say whether the advisor was emailed about the change.
const emailNote = (emailSent) =>
  emailSent ? ' They were notified by email.' : ' The notification email could not be sent.';

function removalMessage(advisor, flaggedStudentCount, emailSent) {
  const base = `${advisor.fullName} was removed from the advising system.${emailNote(emailSent)}`;
  if (!flaggedStudentCount) return base;
  const students = flaggedStudentCount === 1 ? '1 advising student was' : `${flaggedStudentCount} advising students were`;
  return `${base} ${students} flagged on the Advisor assignments page for reassignment.`;
}

export default function AdvisorsPage() {
  const [state, setState] = useState({ status: 'loading', advisors: [], error: null });
  const [pendingRemoval, setPendingRemoval] = useState(null);
  const [removing, setRemoving] = useState(false);
  const [message, setMessage] = useState(null);

  const loadAdvisors = useCallback(async () => {
    setState((current) => ({ ...current, status: 'loading' }));
    try {
      const { advisors } = await listAdvisors();
      setState({ status: 'ready', advisors, error: null });
    } catch (error) {
      setState({ status: 'error', advisors: [], error });
    }
  }, []);

  useEffect(() => {
    loadAdvisors();
  }, [loadAdvisors]);

  function handleAdded(advisor, emailSent) {
    setMessage({ tone: 'success', text: `${advisor.fullName} was added to the advising system.${emailNote(emailSent)}` });
    loadAdvisors();
  }

  async function confirmRemoval() {
    setRemoving(true);
    try {
      const { advisor, flaggedStudentCount, emailSent } = await removeAdvisor(pendingRemoval.email);
      setMessage({ tone: 'success', text: removalMessage(advisor, flaggedStudentCount, emailSent) });
      loadAdvisors();
    } catch (error) {
      setMessage({ tone: 'error', text: error.message });
    } finally {
      setPendingRemoval(null);
      setRemoving(false);
    }
  }

  const columns = [
    { key: 'fullName', label: 'Name' },
    { key: 'email', label: 'GUC email' },
    { key: 'assignedStudentCount', label: 'Assigned students' },
    {
      key: 'isActive',
      label: 'Account',
      render: (advisor) => <Badge tone={advisor.isActive ? 'info' : 'warning'}>{advisor.isActive ? 'Active' : 'Deactivated'}</Badge>,
    },
    {
      key: 'actions',
      label: <span className="sr-only">Actions</span>,
      render: (advisor) => (
        <button
          className="button button-quiet"
          type="button"
          onClick={() => {
            setMessage(null);
            setPendingRemoval(advisor);
          }}
          aria-label={`Remove ${advisor.fullName}`}
        >
          <UserMinus size={15} aria-hidden="true" />
          Remove
        </button>
      ),
    },
  ];

  if (state.error?.status === 401) {
    return (
      <div className="page-stack">
        <PageHeading eyebrow="Advising system" title="Advisors" />
        <DatabaseSignIn defaultEmail="tarek.hosny@guc.edu.eg" roleLabel="Coordinator" onSignedIn={loadAdvisors} />
      </div>
    );
  }

  return (
    <div className="page-stack">
      <PageHeading
        eyebrow="Advising system"
        title="Advisors"
        description="Add or remove advisors using their GUC email. Removing an advisor keeps their account and all of their past actions in the schedule history."
      />

      <section className="panel" aria-labelledby="add-advisor-heading">
        <div className="panel-header">
          <div>
            <h2 id="add-advisor-heading">Add an advisor</h2>
            <p className="muted">Enter an advisor's GUC email to see their name before adding them.</p>
          </div>
        </div>
        <AddAdvisorForm onAdded={handleAdded} />
      </section>

      <section className="panel" aria-labelledby="advisor-list-heading">
        <div className="panel-header">
          <div>
            <h2 id="advisor-list-heading">Current advisors</h2>
            <p className="muted">
              {state.status === 'ready' ? `${state.advisors.length} in the advising system` : 'Advisors in the advising system'}
            </p>
          </div>
        </div>

        {message && (
          <div className={message.tone === 'error' ? 'form-error advisor-message' : 'notice advisor-message'} role="status">
            {message.text}
          </div>
        )}

        {pendingRemoval && (
          <div className="notice notice-warning advisor-confirm" role="alertdialog" aria-labelledby="remove-advisor-text">
            <p id="remove-advisor-text">
              Remove <strong>{pendingRemoval.fullName}</strong> ({pendingRemoval.email}) from the advising system?
              Their account and past actions are kept.
              {pendingRemoval.assignedStudentCount > 0 &&
                ` Their ${pendingRemoval.assignedStudentCount} advising student(s) will be flagged for reassignment.`}
            </p>
            <div className="advisor-confirm-actions">
              <button className="button button-secondary" type="button" onClick={() => setPendingRemoval(null)} disabled={removing}>
                Cancel
              </button>
              <button className="button button-danger" type="button" onClick={confirmRemoval} disabled={removing}>
                {removing ? 'Removing...' : 'Remove advisor'}
              </button>
            </div>
          </div>
        )}

        <ResourceState status={state.status} error={state.error} onRetry={loadAdvisors}>
          <DataTable
            columns={columns}
            rows={state.advisors}
            caption="Advisors in the advising system"
            emptyTitle="No advisors yet"
            emptyDescription="Add an advisor using their GUC email to get started."
          />
        </ResourceState>
      </section>
    </div>
  );
}
