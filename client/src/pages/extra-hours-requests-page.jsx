import { ArrowRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { listExtraHoursRequests } from '../services/extra-hours-service.js';
import { formatCreditHours, formatDateTime, formatEgp } from '../utils/format.js';

const toOptions = (allLabel, values) => [{ value: '', label: allLabel }, ...values.map((value) => ({ value, label: value }))];
const STATUS_OPTIONS = toOptions('All decisions', ['Pending', 'Approved', 'Rejected', 'Withdrawn']);
const SETTLEMENT_OPTION_OPTIONS = toOptions('All options', ['Pay Now', 'Next Installment']);
const SETTLEMENT_STATUS_OPTIONS = toOptions('All statuses', ['Awaiting Payment Choice', 'Paid', 'Deferred to Next Installment', 'Failed', 'Cancelled', 'Refunded']);
const EMPTY_FILTERS = { q: '', status: '', advisor: '', settlementOption: '', settlementStatus: '' };

const COLUMNS = [
  {
    key: 'student',
    label: 'Student',
    render: (row) => <><strong>{row.student.fullName}</strong><div className="muted">{row.student.studentId}</div></>,
  },
  { key: 'advisor', label: 'Advisor', render: (row) => row.requestedBy.fullName },
  { key: 'courses', label: 'Courses', render: (row) => row.courses.map(({ code }) => <span className="course-code" key={code}>{code} </span>) },
  { key: 'hours', label: 'Hours', render: (row) => formatCreditHours(row.totalHours) },
  { key: 'cost', label: 'Cost', render: (row) => formatEgp(row.totalCost) },
  { key: 'status', label: 'Decision', render: (row) => <StatusBadge status={row.status} /> },
  { key: 'settlementStatus', label: 'Settlement status', render: (row) => <StatusBadge status={row.settlementStatus} /> },
  { key: 'createdAt', label: 'Submitted', render: (row) => <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time> },
  {
    key: 'open',
    label: <span className="sr-only">Open</span>,
    render: (row) => (
      <Link className="button button-quiet" to={`/extra-hours-requests/${row.id}`} aria-label={`Open the request for ${row.student.fullName}`}>
        Open<ArrowRight size={15} aria-hidden="true" />
      </Link>
    ),
  },
];

// /extra-hours-requests (req 84-86, 95)
export default function ExtraHoursRequestsPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const filters = {
    q: params.get('q') ?? '',
    status: params.get('status') ?? '',
    advisor: params.get('advisor') ?? '',
    settlementOption: params.get('settlementOption') ?? '',
    settlementStatus: params.get('settlementStatus') ?? '',
    page: params.get('page') ?? '1',
  };
  const { data, status, error, retry } = useResource(listExtraHoursRequests, [filters]);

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
    <section className="page-stack" aria-label="Extra-hours requests">
      <PageHeading
        eyebrow="Requests"
        title="Extra-hours requests"
        description={user.role === 'coordinator'
          ? 'Approval confirms the rules and the cost; the hours activate only after the student settles.'
          : 'Requests you made and those of your assigned students. Start a new one from a student\'s draft schedule.'}
        backTo="/"
        backLabel="Back to overview"
      />
      <section className="panel">
        <FilterBar
          search={filters.q}
          onSearch={(q) => change({ q })}
          searchLabel="Search by student ID"
          placeholder="Student ID, e.g. 64-12345"
          filters={[
            { key: 'status', label: 'Coordinator decision', value: filters.status, options: STATUS_OPTIONS },
            { key: 'advisor', label: 'Requesting Advisor', value: filters.advisor, options: advisorOptions },
            { key: 'settlementOption', label: 'Settlement option', value: filters.settlementOption, options: SETTLEMENT_OPTION_OPTIONS, group: 'Settlement' },
            { key: 'settlementStatus', label: 'Settlement status', value: filters.settlementStatus, options: SETTLEMENT_STATUS_OPTIONS, group: 'Settlement' },
          ]}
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
                rowTo={(row) => `/extra-hours-requests/${row.id}`}
                caption="Extra-hours requests"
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
