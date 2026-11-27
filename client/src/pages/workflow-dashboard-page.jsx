import { Link, useSearchParams } from 'react-router-dom';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getWorkflowDashboard } from '../services/workflow-dashboard-service.js';
import { formatCount, formatDateTime } from '../utils/format.js';
import '../styles/workflow-dashboard.css';

const GROUP_OPTIONS = [
  { value: 'studentType', label: 'Student type' },
  { value: 'requestType', label: 'Request type' },
  { value: 'advisor', label: 'Advisor' },
];

// Req 6: the statuses of each student type, shown as two sections of the list
const asOptions = (statuses) => statuses.map((status) => ({ value: status, label: status }));
const STATUS_OPTIONS = [
  { value: '', label: 'All workflow statuses' },
  {
    group: 'Normal students',
    options: asOptions(['Not Assigned', 'Schedule Assigned', 'Swap Request Open', 'Swap Completed', 'Swap Withdrawn', 'Swap Expired']),
  },
  {
    group: 'Advising students',
    options: asOptions([
      'Not Started', 'Draft', 'Ready for Student Review', 'Change Request Pending', 'Pending Approval',
      'Awaiting Payment Choice', 'Deferred to Next Installment', 'Ready to Process', 'Processed', 'Reopened',
    ]),
  },
];

const REQUEST_TYPE_OPTIONS = [
  { value: '', label: 'All request types' },
  { value: 'Swap', label: 'Swap' },
  { value: 'Slot change', label: 'Slot change' },
  { value: 'Extra-hours approval', label: 'Extra-hours approval' },
  { value: 'Extra-hours payment', label: 'Extra-hours payment' },
  { value: 'Mandatory-course removal', label: 'Mandatory-course removal' },
  { value: 'Exit exam', label: 'Exit exam' },
  { value: 'Graduation plan', label: 'Graduation plan' },
];

// "4 pending slot-change requests, Open schedule swap": the same request is counted, not repeated
const AWAITING_PLURALS = {
  'Open schedule swap': 'open schedule swaps',
  'Pending slot-change request': 'pending slot-change requests',
  'Pending extra-hours request': 'pending extra-hours requests',
  'Extra-hours payment choice': 'extra-hours payment choices',
  'Pending mandatory-course removal': 'pending mandatory-course removals',
  'Pending exit-exam request': 'pending exit-exam requests',
  'Graduation plan awaiting Coordinator decision': 'graduation plans awaiting Coordinator decision',
};
const summarizeAwaiting = (awaiting) => {
  const counts = new Map();
  for (const { label } of awaiting) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts].map(([label, count]) => (count === 1 ? label : `${count} ${AWAITING_PLURALS[label] ?? `× ${label}`}`)).join(', ');
};

const REVIEW_PATHS = {
  'Slot change': '/slot-change-requests',
  'Extra-hours approval': '/extra-hours-requests',
  'Extra-hours payment': '/extra-hours-requests',
  'Mandatory-course removal': '/mandatory-course-removals',
  'Exit exam': '/exit-exam-requests',
  'Graduation plan': '/graduation-plans',
};

function AwaitingLinks({ requests, query }) {
  const summary = summarizeAwaiting(requests);
  if (!requests.some((request) => request.id && REVIEW_PATHS[request.type])) return summary || 'None';
  function reviewLink(request) {
    const path = REVIEW_PATHS[request.type];
    return path && request.id
      ? <Link className="inline-link" to={`${path}/${encodeURIComponent(request.id)}?${query}`}>{request.label}</Link>
      : request.label;
  }
  if (requests.length === 1) return reviewLink(requests[0]);
  return <details className="workflow-dashboard-requests">
    <summary>{summary}</summary>
    <ul>{requests.map((request, index) => <li key={request.id ?? index}>
      {reviewLink(request)} {request.date && <time dateTime={request.date}>{formatDateTime(request.date)}</time>}
    </li>)}</ul>
  </details>;
}

const dashboardColumns = (query) => [
  { key: 'studentId', label: 'Student ID' },
  { key: 'fullName', label: 'Student name', render: (row) => <Link className="inline-link" to={`/students/${encodeURIComponent(row.studentId)}?${query}`}>{row.fullName}</Link> },
  { key: 'studentType', label: 'Student type' },
  { key: 'advisor', label: 'Advisor', render: (row) => row.advisor?.fullName ?? 'Unassigned' },
  { key: 'workflowStatus', label: 'Workflow status', render: (row) => <StatusBadge status={row.workflowStatus} /> },
  { key: 'blockingStep', label: 'Blocking step', render: (row) => row.blockingStep ?? 'None' },
  {
    key: 'awaiting',
    label: 'Awaiting action',
    render: (row) => <AwaitingLinks requests={row.awaiting} query={query} />,
  },
];

// /workflow-dashboard (Req 122)
export default function WorkflowDashboardPage() {
  const [params, setParams] = useSearchParams();
  const filters = {
    termId: params.get('termId') ?? '',
    q: params.get('q') ?? '',
    status: params.get('status') ?? '',
    requestType: params.get('requestType') ?? '',
    group: params.get('group') ?? 'studentType',
    page: params.get('page') ?? '1',
  };
  const { data, status, error, retry } = useResource(getWorkflowDashboard, [filters]);
  const isFiltered = Boolean(filters.q || filters.status || filters.requestType);

  function change(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.set('page', '1');
    setParams(next, { replace: key === 'q' });
  }

  function clearFilters() {
    const next = new URLSearchParams(params);
    next.delete('q');
    next.delete('status');
    next.delete('requestType');
    next.set('page', '1');
    setParams(next, { replace: true });
  }

  const returnParams = new URLSearchParams(params);
  if (data?.term?.id) returnParams.set('termId', data.term.id);
  const columns = dashboardColumns(new URLSearchParams({ returnTo: `/workflow-dashboard?${returnParams}` }));
  const rows = data?.items ?? [];
  const groups = data?.groups?.[filters.group] ?? [];
  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  // Req 122: schedules are prepared before a term starts, so the Coordinator can look at any term.
  // It opens on the term whose classes are running.
  const termName = (term) => `${term.season} ${term.academicYear}`;
  const termOptions = (data?.terms ?? (data?.term ? [data.term] : [])).map((term) => ({ value: term.id, label: termName(term) }));

  return (
    <section className="page-stack" aria-label="Pending work">
      <PageHeading
        eyebrow="Scheduling"
        title="Pending work"
        description="System-derived student workflow status and requests awaiting action."
        backTo="/"
        backLabel="Back to overview"
      />
      <section className="panel">
        <FilterBar
          search={filters.q}
          onSearch={(value) => change('q', value)}
          searchLabel="Search pending work"
          placeholder="Student ID or name"
          filters={[
            ...(termOptions.length ? [{ key: 'termId', label: 'Term', value: filters.termId || data?.term?.id || '', options: termOptions, removable: false }] : []),
            { key: 'status', label: 'Workflow status', value: filters.status, options: STATUS_OPTIONS },
            { key: 'requestType', label: 'Request type', value: filters.requestType, options: REQUEST_TYPE_OPTIONS, group: 'Pending work' },
            { key: 'group', label: 'Group by', value: filters.group, options: GROUP_OPTIONS, group: 'Display', removable: false },
          ]}
          onFilterChange={change}
          onClear={isFiltered ? clearFilters : undefined}
        />
        <ResourceState status={status} error={error} onRetry={retry}>
          {data && (
            <>
              <p className="muted" role="status">
                {data.term ? `${termName(data.term)}: ` : ''}{formatCount(data.totals.students, 'student')}, {formatCount(data.totals.awaitingRequests, 'awaiting request')}.
              </p>
              {groups.length > 0 && (
                <div className="workflow-dashboard-summary-grid">
                  {groups.map((group) => {
                    const awaitingCount = group.awaitingCount ?? group.studentIds.length;
                    const content = (
                      <>
                        <strong>{group.key}</strong>
                        <span>{group.count} {group.count === 1 ? 'student' : 'students'}</span>
                        <span>{awaitingCount} with requests awaiting action</span>
                      </>
                    );
                    return (
                      <section className="workflow-dashboard-summary-card" key={group.key} aria-label={group.key}>
                        {filters.group === 'requestType'
                          ? <button type="button" className="workflow-dashboard-summary-button" onClick={() => change('requestType', group.key)}>
                              {content}
                            </button>
                          : <div className="workflow-dashboard-summary-display">{content}</div>}
                      </section>
                    );
                  })}
                </div>
              )}
              <div className="data-table-summary">
                <nav className="pagination" aria-label="Pending work pages">
                  <button type="button" className="button button-secondary" disabled={data.page <= 1} onClick={() => change('page', String(data.page - 1))}>Previous page</button>
                  <span>Page {data.page} of {pageCount}</span>
                  <button type="button" className="button button-secondary" disabled={data.page >= pageCount} onClick={() => change('page', String(data.page + 1))}>Next page</button>
                </nav>
              </div>
              {rows.length === 0 ? (
                <DataTable
                  columns={columns}
                  rows={[]}
                  rowKey="studentId"
                  caption="Pending work"
                  emptyTitle={isFiltered ? 'No pending work matches these filters' : 'No pending work yet'}
                  emptyDescription={isFiltered
                    ? 'Try a different search or clear the filters.'
                    : 'Students with workflow information will appear here.'}
                />
              ) : (
                <DataTable
                  columns={columns}
                  rows={rows}
                  rowKey="studentId"
                  rowTo={(row) => `/students/${encodeURIComponent(row.studentId)}?${new URLSearchParams({ returnTo: `/workflow-dashboard?${returnParams}` })}`}
                  caption="Pending work"
                />
              )}
            </>
          )}
        </ResourceState>
      </section>
    </section>
  );
}
