import { useState } from 'react';
import { Download } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { exportScheduleActivities, listScheduleActivities } from '../services/schedule-activity-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/schedule-activity.css';

const FILTER_KEYS = ['q', 'action', 'from', 'to'];
const ACTION_OPTIONS = [
  { value: '', label: 'All actions' },
  { value: 'Processed', label: 'Processed' },
  { value: 'Reopened', label: 'Reopened' },
];

const COLUMNS = [
  { key: 'studentId', label: 'Student ID', render: (row) => row.student.studentId },
  { key: 'studentName', label: 'Student name', render: (row) => row.student.fullName },
  { key: 'action', label: 'Action', render: (row) => <StatusBadge status={row.action} /> },
  { key: 'scheduleVersion', label: 'Schedule version', render: (row) => row.scheduleVersion },
  { key: 'staffName', label: 'Staff name', render: (row) => row.staff?.fullName ?? 'Not available' },
  { key: 'staffEmail', label: 'Staff email', render: (row) => row.staff?.email ?? 'Not available' },
  { key: 'staffRole', label: 'Staff role', render: (row) => row.staff?.role ?? 'Not available' },
  { key: 'createdAt', label: 'Date and time', render: (row) => <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time> },
  { key: 'reason', label: 'Reopening reason', render: (row) => row.reason ?? 'Not available' },
];

// /schedule-activity (req 123-126)
export default function ScheduleActivityPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const filters = {
    ...Object.fromEntries(FILTER_KEYS.map((key) => [key, params.get(key) ?? ''])),
    page: params.get('page') ?? '1',
  };
  const invalidRange = Boolean(filters.from && filters.to && filters.from > filters.to);
  const { data, status, error, retry } = useResource(listScheduleActivities, [filters]);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(null);
  const isFiltered = FILTER_KEYS.some((key) => filters[key]);

  function change(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.set('page', '1');
    setParams(next, { replace: key === 'q' });
  }

  function clearFilters() {
    setParams({ page: '1' });
  }

  async function download() {
    setExporting(true);
    setExportError(null);
    try {
      await exportScheduleActivities(user, { ...filters, page: '' });
    } catch (failure) {
      setExportError(failure.message);
    } finally {
      setExporting(false);
    }
  }

  const actionOptions = data?.filterOptions?.actions
    ? [{ value: '', label: 'All actions' }, ...data.filterOptions.actions.map((value) => ({ value, label: value }))]
    : ACTION_OPTIONS;
  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section className="page-stack" aria-label="Schedule activity history">
      <PageHeading
        eyebrow="Scheduling"
        title="Schedule activity history"
        description="View automatically recorded schedule processing and reopening actions."
        backTo="/"
        backLabel="Back to overview"
        actions={(
          <button type="button" className="button button-primary" onClick={download} disabled={exporting || invalidRange || !data?.total}>
            <Download size={16} aria-hidden="true" />{exporting ? 'Exporting...' : 'Export history'}
          </button>
        )}
      />
      {invalidRange && <div className="form-error" role="alert">From date must be on or before to date.</div>}
      {exportError && <div className="form-error" role="alert">{exportError}</div>}
      <section className="panel">
        <FilterBar
          search={filters.q}
          onSearch={(value) => change('q', value)}
          searchLabel="Search history"
          placeholder="Student ID, staff name or GUC email"
          filters={[{ key: 'action', label: 'Action', value: filters.action, options: actionOptions }]}
          onFilterChange={change}
          onClear={isFiltered ? clearFilters : undefined}
        />
        <div className="schedule-activity-date-filters">
          <div>
            <label htmlFor="schedule-activity-from">From date</label>
            <input id="schedule-activity-from" type="date" value={filters.from} max={filters.to || undefined} onChange={(event) => change('from', event.target.value)} />
          </div>
          <div>
            <label htmlFor="schedule-activity-to">To date</label>
            <input id="schedule-activity-to" type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => change('to', event.target.value)} />
          </div>
        </div>
        <ResourceState status={status} error={error} onRetry={retry}>
          {data && (
            <>
              <p className="muted" role="status">{data.total} {data.total === 1 ? 'activity' : 'activities'}.</p>
              <DataTable
                columns={COLUMNS}
                rows={data.items}
                caption="Schedule activity history"
                emptyTitle={isFiltered ? 'No schedule activity matches these filters' : 'No schedule activity yet'}
                emptyDescription={isFiltered ? 'Try a different search or clear the filters.' : 'Schedule processing and reopening actions will appear here.'}
              />
              <nav className="pagination" aria-label="Schedule activity pages">
                <button type="button" className="button button-secondary" disabled={data.page <= 1} onClick={() => change('page', String(data.page - 1))}>Previous page</button>
                <span>Page {data.page} of {pageCount}</span>
                <button type="button" className="button button-secondary" disabled={data.page >= pageCount} onClick={() => change('page', String(data.page + 1))}>Next page</button>
              </nav>
            </>
          )}
        </ResourceState>
      </section>
    </section>
  );
}
