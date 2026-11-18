import { useParams } from 'react-router-dom';
import ExtraHoursRequestDetails from '../components/extra-hours-request-details.jsx';
import ExtraHoursSettlementPanel from '../components/extra-hours-settlement-panel.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getMyExtraHoursRequests } from '../services/extra-hours-service.js';
import { formatDateTime } from '../utils/format.js';
import { courseCodes } from './my-extra-hours-requests-page.jsx';

// What the current status means for the student (req 95)
const statusMessage = (request) => {
  if (request.status === 'Pending') return 'The Coordinator has not decided yet.';
  if (request.status === 'Rejected') return 'The Coordinator rejected this request.';
  if (request.status === 'Withdrawn') return 'Your Advisor withdrew this request.';
  if (request.settlementStatus === 'Awaiting Payment Choice') return 'Approved. Next, choose how to pay. The hours are added only after that.';
  return `Approved. Payment status: ${request.settlementStatus}.`;
};

// /my-extra-hours-requests/:requestId (req 95): one of the student's own requests
export default function MyExtraHoursRequestDetailPage() {
  const { requestId } = useParams();
  const { data, status, error, retry } = useResource(getMyExtraHoursRequests, []);
  const request = data?.items.find(({ id }) => id === requestId);

  return (
    <section className="page-stack" aria-label="Extra-hours request">
      <PageHeading
        eyebrow="Extra-hours request"
        title={request ? courseCodes(request) : 'Extra-hours request'}
        description={request ? statusMessage(request) : undefined}
        backTo="/my-extra-hours-requests"
        backLabel="Back to my requests"
      />
      <ResourceState status={status} error={error} onRetry={retry} empty={!request} emptyTitle="Request not found" emptyDescription="This request does not exist or is not yours.">
        {request && (
          <>
            <section className="panel">
              <div className="panel-header"><h2>Status</h2><StatusBadge status={request.status} /></div>
              {request.responseNote && <p><strong>Coordinator&apos;s note:</strong> {request.responseNote}</p>}
              <p className="muted">
                {request.term.season} {request.term.academicYear} term. Submitted <time dateTime={request.createdAt}>{formatDateTime(request.createdAt)}</time> by {request.requestedBy.fullName}.
              </p>
            </section>
            <ExtraHoursSettlementPanel request={request} />
            <ExtraHoursRequestDetails request={{ ...request, history: request.history.map((entry, index) => ({ ...entry, key: index })) }} />
          </>
        )}
      </ResourceState>
    </section>
  );
}
