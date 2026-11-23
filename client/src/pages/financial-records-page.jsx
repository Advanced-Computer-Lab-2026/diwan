import { useState } from 'react';
import { ArrowRight, ArrowUpFromLine } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { exportFinancialRecords, listFinancialRecords } from '../services/financial-record-service.js';
import { formatDateTime, formatEgp } from '../utils/format.js';
import '../styles/financial-records.css';

const reversalLabel = (row) => (row.canReverse ? (row.kind === 'Payment' ? 'Refund requested' : 'Cancellation requested') : null);
const toOptions = (allLabel, values) => [{ value: '', label: allLabel }, ...values.map((value) => ({ value, label: value }))];
const STATUS_OPTIONS = toOptions('All statuses', ['Paid', 'Deferred to Next Installment', 'Pending', 'Failed', 'Cancelled', 'Refunded']);
const OPTION_OPTIONS = toOptions('All options', ['Pay Now', 'Next Installment']);
const FILTER_KEYS = ['q', 'status', 'settlementOption', 'from', 'to'];

const COLUMNS = [
  { key: 'reference', label: 'Reference', render: (row) => <><strong>{row.reference}</strong>{row.gatewayReference && <div className="muted">{row.gatewayReference}</div>}</> },
  { key: 'student', label: 'Student', render: (row) => <>{row.student.fullName}<div className="muted">{row.student.studentId}</div></> },
  { key: 'request', label: 'Request', render: (row) => <><span className="course-code">{row.request.courses.map(({ code }) => code).join(', ')}</span><div className="muted">{row.request.id}</div></> },
  { key: 'amount', label: 'Amount', render: (row) => formatEgp(row.amount) },
  { key: 'option', label: 'Settlement option', render: (row) => row.settlementOption },
  { key: 'status', label: 'Status', render: (row) => <span className="financial-record-status"><StatusBadge status={row.status} />{reversalLabel(row) && <StatusBadge status={reversalLabel(row)} />}</span> },
  { key: 'date', label: 'Date', render: (row) => <time dateTime={row.date}>{formatDateTime(row.date)}</time> },
  {
    key: 'open',
    label: <span className="sr-only">Open</span>,
    render: (row) => (
      <Link className="button button-quiet" to={`/financial-records/${row.id}`} aria-label={`Open ${row.reference} for ${row.student.fullName}`}>
        Open<ArrowRight size={15} aria-hidden="true" />
      </Link>
    ),
  },
];

// /financial-records (req 98-101, 127)
export default function FinancialRecordsPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const filters = { ...Object.fromEntries(FILTER_KEYS.map((key) => [key, params.get(key) ?? ''])), page: params.get('page') ?? '1' };
  const { data, status, error, retry } = useResource(listFinancialRecords, [filters]);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(null);

  function change(updates) {
    const next = { ...filters, page: '1', ...updates };
    setParams(Object.fromEntries(Object.entries(next).filter(([, value]) => value !== '')), { replace: true });
  }

  async function download() {
    setExporting(true);
    setExportError(null);
    try { await exportFinancialRecords(user, filters); } catch (failure) { setExportError(failure.message); } finally { setExporting(false); }
  }

  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const isFiltered = FILTER_KEYS.some((key) => filters[key]);

  return (
    <section className="page-stack" aria-label="Financial records">
      <PageHeading
        eyebrow="Finance"
        title="Extra-hours financial records"
        description="Every extra-hours payment and deferred charge. Refunds and cancellations happen only after the student's Advisor asks for them."
        backTo="/"
        backLabel="Back to overview"
        actions={(
          <button type="button" className="button button-primary" onClick={download} disabled={exporting || !data?.total}>
            <ArrowUpFromLine size={16} aria-hidden="true" />{exporting ? 'Exporting...' : 'Export records'}
          </button>
        )}
      />
      {exportError && <div className="form-error" role="alert">{exportError}</div>}
      <section className="panel" aria-label="Financial record search and results">
        <FilterBar
          search={filters.q}
          onSearch={(q) => change({ q })}
          searchLabel="Search records"
          placeholder="Student ID, request ID or reference"
          filters={[
            { key: 'settlementOption', label: 'Settlement option', value: filters.settlementOption, options: OPTION_OPTIONS },
            { key: 'status', label: 'Status', value: filters.status, options: STATUS_OPTIONS },
          ]}
          onFilterChange={(key, value) => change({ [key]: value })}
          onClear={isFiltered ? () => change(Object.fromEntries(FILTER_KEYS.map((key) => [key, '']))) : undefined}
        />
        <div className="financial-record-dates">
          <div className="financial-record-date">
            <label htmlFor="financial-record-from">From date</label>
            <input id="financial-record-from" type="date" value={filters.from} max={filters.to || undefined} onChange={(event) => change({ from: event.target.value })} />
          </div>
          <div className="financial-record-date">
            <label htmlFor="financial-record-to">To date</label>
            <input id="financial-record-to" type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => change({ to: event.target.value })} />
          </div>
        </div>
        <ResourceState status={status} error={error} onRetry={retry}>
          {data && (
            <>
              <p className="muted" role="status">{data.total} {data.total === 1 ? 'record' : 'records'}. Dates are Cairo days; the export uses the same filters.</p>
              <DataTable
                columns={COLUMNS}
                rows={data.items}
                caption="Extra-hours financial records"
                emptyTitle={isFiltered ? 'No records match these filters' : 'No financial records yet'}
                emptyDescription={isFiltered ? 'Try a different search or clear the filters.' : 'A record appears when a student pays or defers approved extra hours.'}
              />
              <nav className="pagination" aria-label="Financial record pages">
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
