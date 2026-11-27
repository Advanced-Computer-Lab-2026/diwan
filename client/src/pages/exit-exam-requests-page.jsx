import { ArrowRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useResource } from '../hooks/use-resource.js';
import { listExitExamRequests } from '../services/exit-exam-service.js';
import { formatDateTime } from '../utils/format.js';

const STATUS_OPTIONS = [{ value: '', label: 'All statuses' }, ...['Pending', 'Approved', 'Rejected'].map((value) => ({ value, label: value }))];
const EMPTY_FILTERS = { q: '', status: '' };

const COLUMNS = [
  {
    key: 'student',
    label: 'Student',
    render: (row) => <><strong>{row.student.fullName}</strong><div className="muted">{row.student.studentId}</div></>,
  },
  { key: 'course', label: 'Course', render: (row) => <><span className="course-code">{row.course.code}</span><div className="muted">{row.course.name}</div></> },
  { key: 'advisor', label: 'Requesting Advisor', render: (row) => row.requestedBy },
  { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
  { key: 'createdAt', label: 'Submitted', render: (row) => <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time> },
  {
    key: 'open',
    label: <span className="sr-only">Open</span>,
    render: (row) => (
      <Link className="button button-quiet" to={`/exit-exam-requests/${row.id}`} aria-label={`Open the exit-exam request for ${row.student.fullName}`}>
        Open<ArrowRight size={15} aria-hidden="true" />
      </Link>
    ),
  },
];

// /exit-exam-requests (req 109): the Coordinator's list
export default function ExitExamRequestsPage() {
  const [params, setParams] = useSearchParams();
  const filters = { q: params.get('q') ?? '', status: params.get('status') ?? '', page: params.get('page') ?? '1' };
  const { data, status, error, retry } = useResource(listExitExamRequests, [filters]);

  // Every change goes into the URL, so a refresh or the back link keeps the same results
  function change(updates) {
    const next = { ...filters, page: '1', ...updates };
    setParams(Object.fromEntries(Object.entries(next).filter(([, value]) => value !== '')), { replace: true });
  }

  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section className="page-stack" aria-label="Exit-exam requests">
      <PageHeading
        eyebrow="Graduation"
        title="Exit-exam requests"
        description="Approve an exit exam only when the student's one remaining failed course cannot be repeated before graduation."
        backTo="/"
        backLabel="Back to overview"
      />
      <section className="panel">
        <FilterBar
          search={filters.q}
          onSearch={(q) => change({ q })}
          searchLabel="Search by student ID"
          placeholder="Student ID, e.g. 58-10321"
          filters={[{ key: 'status', label: 'Status', value: filters.status, options: STATUS_OPTIONS }]}
          onFilterChange={(key, value) => change({ [key]: value })}
          onClear={() => change(EMPTY_FILTERS)}
        />
        <ResourceState status={status} error={error} onRetry={retry}>
          {data && (
            <>
              <div className="data-table-summary">
                <p className="muted" role="status">{data.total} {data.total === 1 ? 'request' : 'requests'}</p>
                <nav className="pagination" aria-label="Request pages">
                  <button type="button" className="button button-secondary" disabled={data.page <= 1} onClick={() => change({ page: String(data.page - 1) })}>Previous page</button>
                  <span>Page {data.page} of {pageCount}</span>
                  <button type="button" className="button button-secondary" disabled={data.page >= pageCount} onClick={() => change({ page: String(data.page + 1) })}>Next page</button>
                </nav>
              </div>
              <DataTable
                columns={COLUMNS}
                rows={data.items}
                rowTo={(row) => `/exit-exam-requests/${row.id}`}
                caption="Exit-exam requests"
                emptyTitle="No requests match these filters"
                emptyDescription="Try a different search or clear the filters."
              />
            </>
          )}
        </ResourceState>
      </section>
    </section>
  );
}
