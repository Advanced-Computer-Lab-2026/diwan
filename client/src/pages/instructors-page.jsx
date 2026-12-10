import { useEffect, useState } from 'react';
import { ArrowRight, Plus } from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useResource } from '../hooks/use-resource.js';
import { listInstructors } from '../services/instructor-service.js';
import '../styles/instructor-contacts.css';

const COLUMNS = [
  { key: 'fullName', label: 'Name', render: (row) => <strong>{row.fullName}</strong> },
  { key: 'email', label: 'Email', render: (row) => row.email },
  { key: 'office', label: 'Office', render: (row) => row.office || 'Not available' },
  {
    key: 'open',
    label: <span className="sr-only">Edit</span>,
    render: (row) => (
      <Link className="button button-quiet" to={`/instructors/${row.id}/edit`} aria-label={`Edit ${row.fullName}`}>
        Edit<ArrowRight size={15} aria-hidden="true" />
      </Link>
    ),
  },
];

// /instructors (Sprint 3): the Administrator keeps lecturers' and TAs' email and office up to date
export default function InstructorsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = { q: params.get('q') ?? '', page: params.get('page') ?? '1' };
  const { data, status, error, retry } = useResource(listInstructors, [filters]);
  const [message] = useState(location.state?.message);

  // The saved message shows once; a refresh does not repeat it
  useEffect(() => {
    if (location.state?.message) navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location, navigate]);

  // Every change goes into the URL, so a refresh or the back link keeps the same results
  function change(updates) {
    const next = { ...filters, page: '1', ...updates };
    setParams(Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== '' && !(key === 'page' && value === '1'))), { replace: true });
  }

  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section className="page-stack" aria-label="Instructors">
      <PageHeading
        eyebrow="Administration"
        title="Instructors"
        description="Lecturers and TAs that offerings and groups are assigned to. Students see their email and office in their schedule."
        backTo="/"
        backLabel="Back to overview"
        actions={<Link className="button button-primary" to="/instructors/new"><Plus size={16} aria-hidden="true" />Add instructor</Link>}
      />
      {message && <div className="notice" role="status">{message}</div>}
      <section className="panel">
        <FilterBar
          search={filters.q}
          onSearch={(q) => change({ q })}
          searchLabel="Search instructors"
          placeholder="Name, email or office"
          filters={[]}
          onClear={() => change({ q: '' })}
        />
        <ResourceState status={status} error={error} onRetry={retry}>
          {data && (
            <>
              <div className="data-table-summary">
                <p className="muted" role="status">{data.total} {data.total === 1 ? 'instructor' : 'instructors'}</p>
                <nav className="pagination" aria-label="Instructor pages">
                  <button type="button" className="button button-secondary" disabled={data.page <= 1} onClick={() => change({ page: String(data.page - 1) })}>Previous page</button>
                  <span>Page {data.page} of {pageCount}</span>
                  <button type="button" className="button button-secondary" disabled={data.page >= pageCount} onClick={() => change({ page: String(data.page + 1) })}>Next page</button>
                </nav>
              </div>
              <DataTable
                columns={COLUMNS}
                rows={data.items}
                rowTo={(row) => `/instructors/${row.id}/edit`}
                caption="Instructors"
                emptyTitle={filters.q ? 'No instructors match these filters' : 'No instructors yet'}
                emptyDescription={filters.q ? 'Try a different search or clear the filters.' : 'Add an instructor and they can be assigned to offerings and groups.'}
              />
            </>
          )}
        </ResourceState>
      </section>
    </section>
  );
}
