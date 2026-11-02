import ExtraHoursRequestDetails from '../components/extra-hours-request-details.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getMyExtraHoursRequests } from '../services/extra-hours-service.js';
import { formatDateTime } from '../utils/format.js';

// /my-extra-hours-requests (req 95)
export default function MyExtraHoursRequestsPage() {
  const { data, status, error, retry } = useResource(getMyExtraHoursRequests, []);
  const items = data?.items ?? [];

  return (
    <section className="page-stack" aria-label="My extra-hours requests">
      <PageHeading
        eyebrow="Requests"
        title="My extra-hours requests"
        description="The hours activate only after the Coordinator approves and the cost is settled."
        backTo="/"
        backLabel="Back to overview"
      />
      <ResourceState status={status} error={error} onRetry={retry} empty={items.length === 0} emptyTitle="No extra-hours requests yet" emptyDescription="A request appears here when your Advisor sends one for you.">
        {items.map((request) => (
          <div className="page-stack" key={request.id}>
            <section className="panel">
              <div className="panel-header"><h2>{request.term.season} {request.term.academicYear}</h2><StatusBadge status={request.status} /></div>
              <p className="muted">Submitted <time dateTime={request.createdAt}>{formatDateTime(request.createdAt)}</time> by {request.requestedBy.fullName}</p>
            </section>
            <ExtraHoursRequestDetails request={{ ...request, history: request.history.map((entry, index) => ({ ...entry, key: index })) }} />
          </div>
        ))}
      </ResourceState>
    </section>
  );
}
