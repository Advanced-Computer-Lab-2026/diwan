import { ArrowRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { formatMajorChange } from '../components/major-comparison.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useResource } from '../hooks/use-resource.js';
import { listMajorChangeRequests } from '../services/major-change-request-service.js';
import { formatDateTime } from '../utils/format.js';

const STATUSES = ['Pending', 'Approved', 'Rejected', 'Withdrawn'];
const STATUS_OPTIONS = [{ value: '', label: 'All statuses' }, ...STATUSES.map((value) => ({ value, label: value }))];
const EMPTY_FILTERS = { q: '', status: '' };

const COLUMNS = [
  {
    key: 'student',
    label: 'Student',
    render: (row) => <><strong>{row.student.fullName}</strong><div className="muted">{row.student.studentId}</div></>,
  },
  { key: 'change', label: 'Change', render: (row) => formatMajorChange(row) },
  { key: 'semester', label: 'Semester', render: (row) => row.student.currentSemester },
  { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
  { key: 'createdAt', label: 'Submitted', render: (row) => <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time> },
  {
    key: 'open',
    label: <span className="sr-only">Open</span>,
    render: (row) => (
      <Link className="button button-quiet" to={`/major-change-requests/${row.id}`} aria-label={`Open the major-change request from ${row.student.fullName}`}>
        Open<ArrowRight size={15} aria-hidden="true" />
      </Link>
    ),
  },
];

// /major-change-requests (Sprint 3): the Coordinator's list
export default function MajorChangeRequestsPage() {
  const [params, setParams] = useSearchParams();
  const filters = { q: params.get('q') ?? '', status: params.get('status') ?? '', page: params.get('page') ?? '1' };
  const { data, status, error, retry } = useResource(listMajorChangeRequests, [filters]);

  // Every change goes into the URL, so a refresh or the back link keeps the same results
  function change(updates) {
    const next = { ...filters, page: '1', ...updates };
    setParams(Object.fromEntries(Object.entries(next).filter(([, value]) => value !== '')), { replace: true });
  }

  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section className="page-stack" aria-label="Major-change requests">
      <PageHeading
        eyebrow="Requests"
        title="Major-change requests"
        description="Students ask to switch between CS and DMET (up to semester 6) or to declare a major. A switch can only be approved once the student has no schedule this term."
        backTo="/"
        backLabel="Back to overview"
      />
      <section className="panel">
        <FilterBar
          search={filters.q}
          onSearch={(q) => change({ q })}
          searchLabel="Search requests"
          placeholder="Student ID or name"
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
                rowTo={(row) => `/major-change-requests/${row.id}`}
                caption="Major-change requests"
                emptyTitle={filters.q || filters.status ? 'No requests match these filters' : 'No major-change requests yet'}
                emptyDescription={filters.q || filters.status ? 'Try a different search or clear the filters.' : 'Requests appear here when students send them.'}
              />
            </>
          )}
        </ResourceState>
      </section>
    </section>
  );
}
