import { ArrowRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StarDisplay } from '../components/star-rating.jsx';
import { useResource } from '../hooks/use-resource.js';
import { listAdvisingFeedback } from '../services/advising-feedback-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/advising-feedback.css';

const termLabel = (term) => `${term.season} ${term.academicYear}`;

// /advising-feedback (Sprint 3): every advisor's average rating, for all terms or one
export default function AdvisingFeedbackPage() {
  const [params, setParams] = useSearchParams();
  const filters = { term: params.get('term') ?? '', page: params.get('page') ?? '1' };
  const { data, status, error, retry } = useResource(listAdvisingFeedback, [filters]);

  // Every change goes into the URL, so a refresh or the back link keeps the same results
  function change(updates) {
    const next = { ...filters, page: '1', ...updates };
    setParams(Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== '' && !(key === 'page' && value === '1'))), { replace: true });
  }

  const detailPath = (row) => `/advising-feedback/${row.advisor.id}${filters.term ? `?${new URLSearchParams({ term: filters.term })}` : ''}`;
  const columns = [
    {
      key: 'advisor',
      label: 'Advisor',
      render: (row) => <><strong>{row.advisor.fullName}</strong><div className="muted">{row.advisor.inAdvisingSystem ? row.advisor.email : 'Removed from the advising system'}</div></>,
    },
    { key: 'average', label: 'Average rating', render: (row) => <StarDisplay value={row.average} /> },
    { key: 'count', label: 'Ratings', render: (row) => row.count },
    { key: 'latestAt', label: 'Latest rating', render: (row) => (row.latestAt ? <time dateTime={row.latestAt}>{formatDateTime(row.latestAt)}</time> : 'Not available') },
    {
      key: 'open',
      label: <span className="sr-only">Open</span>,
      render: (row) => (
        <Link className="button button-quiet" to={detailPath(row)} aria-label={`Open the feedback for ${row.advisor.fullName}`}>
          Open<ArrowRight size={15} aria-hidden="true" />
        </Link>
      ),
    },
  ];
  const termOptions = [{ value: '', label: 'All terms' }, ...(data?.filterOptions.terms ?? []).map((term) => ({ value: term.id, label: termLabel(term) }))];
  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section className="page-stack" aria-label="Advising feedback">
      <PageHeading
        eyebrow="Advising system"
        title="Advising feedback"
        description="Advising students rate their advisor from 1 to 5 stars once their schedule is processed. Ratings are anonymous; averages are worked out from every rating."
        backTo="/"
        backLabel="Back to overview"
      />
      <section className="panel">
        <FilterBar
          filters={[{ key: 'term', label: 'Term', value: filters.term, options: termOptions }]}
          onFilterChange={(key, value) => change({ [key]: value })}
          onClear={() => change({ term: '' })}
        />
        <ResourceState status={status} error={error} onRetry={retry}>
          {data && (
            <>
              <div className="data-table-summary">
                <p className="muted" role="status">{data.total} {data.total === 1 ? 'advisor' : 'advisors'}</p>
                <nav className="pagination" aria-label="Advisor pages">
                  <button type="button" className="button button-secondary" disabled={data.page <= 1} onClick={() => change({ page: String(data.page - 1) })}>Previous page</button>
                  <span>Page {data.page} of {pageCount}</span>
                  <button type="button" className="button button-secondary" disabled={data.page >= pageCount} onClick={() => change({ page: String(data.page + 1) })}>Next page</button>
                </nav>
              </div>
              <DataTable
                columns={columns}
                rows={data.items.map((row) => ({ ...row, id: row.advisor.id }))}
                rowTo={detailPath}
                caption="Average advising rating per advisor"
                emptyTitle="No advisors yet"
                emptyDescription="Advisors appear here once they join the advising system."
              />
            </>
          )}
        </ResourceState>
      </section>
    </section>
  );
}
