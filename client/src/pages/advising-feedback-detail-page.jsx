import { useParams, useSearchParams } from 'react-router-dom';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StarDisplay } from '../components/star-rating.jsx';
import { FEEDBACK_COLUMNS } from '../components/advising-feedback-columns.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getAdvisorFeedback } from '../services/advising-feedback-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/advising-feedback.css';

const termLabel = (term) => `${term.season} ${term.academicYear}`;

// /advising-feedback/:advisorId (Sprint 3): one advisor's average and anonymous comments
export default function AdvisingFeedbackDetailPage() {
  const { advisorId } = useParams();
  const [params, setParams] = useSearchParams();
  const filters = { term: params.get('term') ?? '', page: params.get('page') ?? '1' };
  const { data, status, error, retry } = useResource(getAdvisorFeedback, [advisorId, filters]);

  function change(updates) {
    const next = { ...filters, page: '1', ...updates };
    setParams(Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== '' && !(key === 'page' && value === '1'))), { replace: true });
  }

  const termOptions = [{ value: '', label: 'All terms' }, ...(data?.filterOptions.terms ?? []).map((term) => ({ value: term.id, label: termLabel(term) }))];
  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section className="page-stack" aria-label="Advisor feedback">
      <PageHeading
        eyebrow="Advising system"
        title={data ? `Feedback for ${data.advisor.fullName}` : 'Advisor feedback'}
        description="Every rating this advisor received, newest first. Students are never named."
        backTo={`/advising-feedback${filters.term ? `?${new URLSearchParams({ term: filters.term })}` : ''}`}
        backLabel="Back to advising feedback"
      />
      <ResourceState status={status} error={error} onRetry={retry}>
        {data && (
          <>
            <section className="panel">
              <h2>Summary</h2>
              <dl className="metric-grid">
                <div className="metric"><dt className="detail-label">Average rating</dt><dd><StarDisplay value={data.summary.average} /></dd></div>
                <div className="metric"><dt className="detail-label">Ratings</dt><dd>{data.summary.count}</dd></div>
                <div className="metric"><dt className="detail-label">Latest rating</dt><dd>{data.summary.latestAt ? <time dateTime={data.summary.latestAt}>{formatDateTime(data.summary.latestAt)}</time> : 'Not available'}</dd></div>
              </dl>
              {!data.advisor.inAdvisingSystem && <div className="notice notice-warning" role="status">This advisor was removed from the advising system. Their ratings are kept.</div>}
            </section>
            <section className="panel">
              <h2>Ratings and comments</h2>
              <FilterBar
                filters={[{ key: 'term', label: 'Term', value: filters.term, options: termOptions }]}
                onFilterChange={(key, value) => change({ [key]: value })}
                onClear={() => change({ term: '' })}
              />
              <div className="data-table-summary">
                <p className="muted" role="status">{data.total} {data.total === 1 ? 'rating' : 'ratings'}</p>
                <nav className="pagination" aria-label="Rating pages">
                  <button type="button" className="button button-secondary" disabled={data.page <= 1} onClick={() => change({ page: String(data.page - 1) })}>Previous page</button>
                  <span>Page {data.page} of {pageCount}</span>
                  <button type="button" className="button button-secondary" disabled={data.page >= pageCount} onClick={() => change({ page: String(data.page + 1) })}>Next page</button>
                </nav>
              </div>
              <DataTable
                columns={FEEDBACK_COLUMNS}
                rows={data.items}
                caption={`Ratings for ${data.advisor.fullName}`}
                emptyTitle={filters.term ? 'No ratings match these filters' : 'No ratings yet'}
                emptyDescription={filters.term ? 'Try a different search or clear the filters.' : 'Ratings appear here once this advisor\'s students rate a processed schedule.'}
              />
            </section>
          </>
        )}
      </ResourceState>
    </section>
  );
}
