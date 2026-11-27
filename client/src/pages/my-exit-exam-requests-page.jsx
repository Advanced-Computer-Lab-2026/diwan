import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getMyExitExamRequests } from '../services/exit-exam-service.js';
import { formatDateTime } from '../utils/format.js';

// What each status means for the student (req 115)
const STATUS_MEANING = {
  Pending: 'Waiting for the Coordinator to decide.',
  Approved: 'You can take an exit exam for this course instead of repeating it.',
  Rejected: 'Your Advisor will place this course in a term instead.',
};

const COLUMNS = [
  { key: 'course', label: 'Course', render: (row) => <><span className="course-code">{row.course.code}</span><div className="muted">{row.course.name}</div></> },
  { key: 'status', label: 'Status', render: (row) => <><StatusBadge status={row.status} /><div className="muted">{STATUS_MEANING[row.status]}</div></> },
  { key: 'responseNote', label: 'Coordinator response', render: (row) => row.responseNote || 'Not available' },
  { key: 'requestedBy', label: 'Requested by', render: (row) => row.requestedBy },
  { key: 'createdAt', label: 'Submitted', render: (row) => <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time> },
  { key: 'decidedAt', label: 'Decided', render: (row) => (row.decidedAt ? <time dateTime={row.decidedAt}>{formatDateTime(row.decidedAt)}</time> : 'Not available') },
];

// /my-exit-exam-requests (req 115)
export default function MyExitExamRequestsPage() {
  const { data, status, error, retry } = useResource(getMyExitExamRequests, []);
  const items = data?.items ?? [];

  return (
    <section className="page-stack" aria-label="My exit-exam requests">
      <PageHeading
        eyebrow="Graduation"
        title="My exit-exam requests"
        description="Your Advisor requests an exit exam when your one remaining failed course cannot be repeated before graduation."
        backTo="/my-requests"
        backLabel="Back to my requests"
      />
      <ResourceState status={status} error={error} onRetry={retry} empty={items.length === 0} emptyTitle="No exit-exam requests" emptyDescription="A request appears here when your Advisor sends one for you.">
        <section className="panel">
          <DataTable caption="My exit-exam requests" columns={COLUMNS} rows={items} />
        </section>
      </ResourceState>
    </section>
  );
}
