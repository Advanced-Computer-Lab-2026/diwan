import { ArrowRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { listGraduationPlans } from '../services/graduation-plan-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/graduation-plans.css';

// Req 110-111: a Coordinator never sees private drafts
const STATUSES = { coordinator: ['Submitted', 'Accepted'], advisor: ['Draft', 'Submitted', 'Accepted'] };
const EMPTY_FILTERS = { q: '', status: '', advisor: '', from: '', to: '' };

const columns = (isCoordinator) => [
  {
    key: 'student',
    label: 'Student',
    render: (row) => <><strong>{row.student.fullName}</strong><div className="muted">{row.student.studentId}</div></>,
  },
  ...(isCoordinator ? [{ key: 'advisor', label: 'Advisor', render: (row) => <>{row.advisor.fullName}<div className="muted">{row.advisor.email}</div></> }] : []),
  { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
  { key: 'submittedAt', label: 'Submitted', render: (row) => (row.submittedAt ? <time dateTime={row.submittedAt}>{formatDateTime(row.submittedAt)}</time> : 'Not available') },
  {
    key: 'open',
    label: <span className="sr-only">Open</span>,
    render: (row) => (
      <Link className="button button-quiet" to={`/graduation-plans/${row.id}`} aria-label={`Open the graduation plan for ${row.student.fullName}`}>
        Open<ArrowRight size={15} aria-hidden="true" />
      </Link>
    ),
  },
];

// /graduation-plans (reqs 110-112): an Advisor's own plans, or every submitted plan for a Coordinator
export default function GraduationPlansPage() {
  const { user } = useAuth();
  const isCoordinator = user.role === 'coordinator';
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries([...Object.keys(EMPTY_FILTERS), 'page'].map((key) => [key, params.get(key) ?? (key === 'page' ? '1' : '')]));
  const { data, status, error, retry } = useResource(listGraduationPlans, [filters]);

  // Every change goes into the URL, so a refresh or the back link keeps the same results
  function change(updates) {
    const next = { ...filters, page: '1', ...updates };
    setParams(Object.fromEntries(Object.entries(next).filter(([, value]) => value !== '')), { replace: true });
  }

  const statusOptions = [{ value: '', label: 'All statuses' }, ...STATUSES[isCoordinator ? 'coordinator' : 'advisor'].map((value) => ({ value, label: value }))];
  const filterList = [
    { key: 'status', label: 'Status', value: filters.status, options: statusOptions },
    ...(isCoordinator ? [{ key: 'advisor', label: 'Advisor', value: filters.advisor, options: data?.filterOptions.advisor ?? [{ value: '', label: 'All advisors' }] }] : []),
  ];
  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section className="page-stack" aria-label="Graduation plans">
      <PageHeading
        eyebrow="Graduation"
        title="Graduation plans"
        description={isCoordinator
          ? 'Submitted plans waiting for a decision and accepted plans. Private drafts are visible only to their Advisor.'
          : 'Plans you created. Drafts are private until you submit them.'}
        backTo="/"
        backLabel="Back to overview"
      />
      <section className="panel">
        <FilterBar
          search={filters.q}
          onSearch={(q) => change({ q })}
          searchLabel={isCoordinator ? 'Search by student ID or Advisor' : 'Search by student ID'}
          placeholder={isCoordinator ? 'Student ID, Advisor name or GUC email' : 'Student ID, e.g. 58-10321'}
          filters={filterList}
          onFilterChange={(key, value) => change({ [key]: value })}
          onClear={() => change(EMPTY_FILTERS)}
        />
        {isCoordinator && (
          <div className="graduation-plans-dates">
            <div>
              <label htmlFor="graduation-plans-from">Submitted from</label>
              <input id="graduation-plans-from" type="date" value={filters.from} onChange={(event) => change({ from: event.target.value })} />
            </div>
            <div>
              <label htmlFor="graduation-plans-to">Submitted to</label>
              <input id="graduation-plans-to" type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => change({ to: event.target.value })} />
            </div>
          </div>
        )}
        <ResourceState status={status} error={error} onRetry={retry}>
          {data && (
            <>
              <p className="muted" role="status">{data.total} {data.total === 1 ? 'plan' : 'plans'}</p>
              <DataTable
                columns={columns(isCoordinator)}
                rows={data.items}
                caption="Graduation plans"
                emptyTitle="No plans match these filters"
                emptyDescription="Try a different search or clear the filters."
              />
              <nav className="pagination" aria-label="Plan pages">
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
