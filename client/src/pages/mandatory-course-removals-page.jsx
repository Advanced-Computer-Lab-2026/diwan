import { ArrowRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useResource } from '../hooks/use-resource.js';
import { listMandatoryCourseRemovals } from '../services/mandatory-course-removal-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/mandatory-course-removals.css';

const STATUSES = ['Pending', 'Approved', 'Rejected'];
const STATUS_OPTIONS = [{ value: '', label: 'All statuses' }, ...STATUSES.map((status) => ({ value: status, label: status }))];
const EMPTY_FILTERS = { q: '', status: '', advisor: '', from: '', to: '' };

const COLUMNS = [
  {
    key: 'student',
    label: 'Student',
    render: (row) => <><strong>{row.student.fullName}</strong><div className="muted">{row.student.studentId}</div></>,
  },
  { key: 'course', label: 'Course', render: (row) => <span className="course-code">{row.course.code}</span> },
  { key: 'advisor', label: 'Advisor', render: (row) => row.requestedBy.fullName },
  { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
  { key: 'createdAt', label: 'Submitted', render: (row) => <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time> },
  {
    key: 'open',
    label: <span className="sr-only">Open</span>,
    render: (row) => (
      <Link className="button button-quiet" to={`/mandatory-course-removals/${row.id}`} aria-label={`Open the request for ${row.student.fullName}`}>
        Open<ArrowRight size={15} aria-hidden="true" />
      </Link>
    ),
  },
];

// /mandatory-course-removals (req 65-68)
export default function MandatoryCourseRemovalsPage() {
  const [params, setParams] = useSearchParams();
  const filters = {
    q: params.get('q') ?? '',
    status: params.get('status') ?? '',
    advisor: params.get('advisor') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    page: params.get('page') ?? '1',
  };
  const { data, status, error, retry } = useResource(listMandatoryCourseRemovals, [filters]);

  function change(updates) {
    const next = { ...filters, page: '1', ...updates };
    setParams(Object.fromEntries(Object.entries(next).filter(([, value]) => value !== '')), { replace: true });
  }

  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const advisorOptions = [
    { value: '', label: 'All advisors' },
    ...(data?.filterOptions.advisors ?? []).map(({ id, fullName }) => ({ value: id, label: fullName })),
  ];

  return (
    <section className="page-stack" aria-label="Mandatory-course removals">
      <PageHeading
        eyebrow="Requests"
        title="Mandatory-course removals"
        description="Approving a request removes the course from the student's mandatory list and any unprocessed draft."
        backTo="/"
        backLabel="Back to overview"
      />
      <section className="panel">
        <FilterBar
          search={filters.q}
          onSearch={(q) => change({ q })}
          searchLabel="Search requests"
          placeholder="Student ID, course code, or Advisor name or email"
          filters={[
            { key: 'status', label: 'Status', value: filters.status, options: STATUS_OPTIONS },
            { key: 'advisor', label: 'Advisor', value: filters.advisor, options: advisorOptions },
          ]}
          onFilterChange={(key, value) => change({ [key]: value })}
          onClear={() => change(EMPTY_FILTERS)}
        />
        <div className="mandatory-course-removal-dates">
          <div><label htmlFor="removal-from">Submitted from</label><input id="removal-from" type="date" value={filters.from} onChange={(event) => change({ from: event.target.value })} /></div>
          <div><label htmlFor="removal-to">Submitted to</label><input id="removal-to" type="date" value={filters.to} onChange={(event) => change({ to: event.target.value })} /></div>
        </div>
        <ResourceState status={status} error={error} onRetry={retry}>
          {data && (
            <>
              <p className="muted" role="status">{data.total} {data.total === 1 ? 'request' : 'requests'}</p>
              <DataTable
                columns={COLUMNS}
                rows={data.items}
                caption="Mandatory-course removal requests"
                emptyTitle="No requests match these filters"
                emptyDescription="Try a different search or clear the filters."
              />
              <nav className="pagination" aria-label="Request pages">
                <button type="button" className="button button-secondary" disabled={data.page <= 1} onClick={() => change({ page: String(data.page - 1) })}>Previous page</button>
                <span>Page {data.page} of {pageCount}</span>
                <button type="button" className="button button-secondary" disabled={data.page >= pageCount} onClick={() => change({ page: String(data.page + 1) })}>Next page</button>
              </nav>
            </>
          )}
        </ResourceState>
      </section>
    </section>
  );
}
