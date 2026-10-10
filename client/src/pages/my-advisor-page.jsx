import { useCallback, useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { DatabaseSignIn } from '../components/database-sign-in.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { getMyAdvisor } from '../services/advisor-service.js';

// Req 15: an advising student sees their assigned advisor's name and GUC email.
export default function MyAdvisorPage() {
  const [state, setState] = useState({ status: 'loading', advisor: null, advisorRemoved: false, error: null });

  const loadAdvisor = useCallback(async () => {
    setState((current) => ({ ...current, status: 'loading' }));
    try {
      const { advisor, advisorRemoved } = await getMyAdvisor();
      setState({ status: 'ready', advisor, advisorRemoved, error: null });
    } catch (error) {
      setState({ status: 'error', advisor: null, advisorRemoved: false, error });
    }
  }, []);

  useEffect(() => {
    loadAdvisor();
  }, [loadAdvisor]);

  const { advisor } = state;

  if (state.error?.status === 401) {
    return (
      <div className="page-stack">
        <PageHeading eyebrow="Advising" title="My advisor" />
        <DatabaseSignIn defaultEmail="omar.hassan@student.guc.edu.eg" roleLabel="advising student" onSignedIn={loadAdvisor} />
      </div>
    );
  }

  return (
    <div className="page-stack">
      <PageHeading eyebrow="Advising" title="My advisor" description="The advisor responsible for your advising schedule." />

      <ResourceState
        status={state.status}
        error={state.error}
        onRetry={loadAdvisor}
        empty={!advisor}
        emptyTitle={state.advisorRemoved ? 'Your advisor is being changed' : 'No advisor assigned yet'}
        emptyDescription={
          state.advisorRemoved
            ? 'Your previous advisor is no longer in the advising system. Your Coordinator will assign you a new advisor soon.'
            : 'Your Coordinator has not assigned you an advisor yet. You will see them here once they do.'
        }
      >
        {advisor && (
          <section className="panel" aria-labelledby="my-advisor-heading">
            <h2 id="my-advisor-heading" className="sr-only">Assigned advisor</h2>
            <div className="detail-grid">
              <div className="detail-item">
                <p className="detail-label">Name</p>
                <p className="detail-value">{advisor.fullName}</p>
              </div>
              <div className="detail-item">
                <p className="detail-label">GUC email</p>
                <p className="detail-value">
                  <a className="inline-link" href={`mailto:${advisor.email}`}>
                    <Mail size={14} aria-hidden="true" /> {advisor.email}
                  </a>
                </p>
              </div>
            </div>
          </section>
        )}
      </ResourceState>
    </div>
  );
}
