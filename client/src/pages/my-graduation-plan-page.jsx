import { GraduationPlanTerms } from '../components/graduation-plan-terms.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getMyGraduationPlan } from '../services/graduation-plan-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/graduation-plans.css';

// /my-graduation-plan (req 114): visible only after the Coordinator accepts it
export default function MyGraduationPlanPage() {
  const { data, status, error, retry } = useResource(getMyGraduationPlan, []);
  // A 404 means there is no accepted plan yet, which is an empty state
  const notYet = status === 'error' && error?.status === 404;
  const plan = data?.plan;

  return (
    <section className="page-stack" aria-label="My graduation plan">
      <PageHeading
        eyebrow="Graduation"
        title="My graduation plan"
        description="The terms in which you will take each remaining course. Your plan appears here once the Coordinator accepts it."
        backTo="/"
        backLabel="Back to overview"
      />
      <ResourceState
        status={notYet ? 'success' : status}
        error={error}
        onRetry={retry}
        empty={notYet}
        emptyTitle="No graduation plan yet"
        emptyDescription="Your plan appears here after your Advisor submits it and the Coordinator accepts it."
      >
        {plan && (
          <>
            <section className="panel">
              <div className="panel-header"><h2>Plan details</h2><StatusBadge status={plan.status} /></div>
              <dl className="detail-grid">
                <div className="detail-item"><dt className="detail-label">Advisor</dt><dd className="detail-value">{plan.advisor.fullName}</dd></div>
                <div className="detail-item"><dt className="detail-label">Accepted</dt><dd className="detail-value">{plan.decidedAt ? <time dateTime={plan.decidedAt}>{formatDateTime(plan.decidedAt)}</time> : 'Not available'}</dd></div>
                <div className="detail-item"><dt className="detail-label">Coordinator note</dt><dd className="detail-value">{plan.responseNote || 'Not available'}</dd></div>
              </dl>
            </section>
            <section className="panel">
              <div className="panel-header"><h2>Courses by term</h2></div>
              <GraduationPlanTerms plan={plan} />
            </section>
          </>
        )}
      </ResourceState>
    </section>
  );
}
