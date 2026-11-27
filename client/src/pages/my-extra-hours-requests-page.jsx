import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getMyExtraHoursRequests } from '../services/extra-hours-service.js';
import { formatCreditHours, formatDateTime, formatEgp } from '../utils/format.js';

export const courseCodes = (request) => request.courses.map(({ code }) => code).join(', ');

const COLUMNS = [
  {
    key: 'courses',
    label: 'Courses',
    render: (row) => <Link className="course-code" to={`/my-extra-hours-requests/${row.id}`}>{courseCodes(row)}</Link>,
  },
  { key: 'hours', label: 'Hours', render: (row) => formatCreditHours(row.totalHours) },
  { key: 'cost', label: 'Total cost', render: (row) => formatEgp(row.totalCost) },
  { key: 'status', label: 'Decision', render: (row) => <StatusBadge status={row.status} /> },
  { key: 'settlement', label: 'Payment status', render: (row) => <StatusBadge status={row.settlementStatus} /> },
  { key: 'createdAt', label: 'Submitted', render: (row) => <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time> },
  {
    key: 'open',
    label: <span className="sr-only">Open</span>,
    render: (row) => (
      <Link className="button button-quiet" to={`/my-extra-hours-requests/${row.id}`} aria-label={`Open the request for ${courseCodes(row)} submitted ${formatDateTime(row.createdAt)}`}>
        Open<ArrowRight size={15} aria-hidden="true" />
      </Link>
    ),
  },
];

// /my-extra-hours-requests (req 95)
export default function MyExtraHoursRequestsPage() {
  const { data, status, error, retry } = useResource(getMyExtraHoursRequests, []);
  const items = data?.items ?? [];

  return (
    <section className="page-stack" aria-label="My extra-hours requests">
      <PageHeading
        eyebrow="Requests"
        title="My extra-hours requests"
        description="Your Advisor requests extra hours for you. Open a request to see its prices and history."
        backTo="/my-requests"
        backLabel="Back to my requests"
      />
      <ResourceState status={status} error={error} onRetry={retry} empty={items.length === 0} emptyTitle="No extra-hours requests yet" emptyDescription="A request appears here when your Advisor sends one for you.">
        <section className="panel">
          <DataTable caption="My extra-hours requests" columns={COLUMNS} rows={items} rowTo={(row) => `/my-extra-hours-requests/${row.id}`} />
        </section>
      </ResourceState>
    </section>
  );
}
