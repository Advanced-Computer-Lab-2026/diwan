import { ArrowRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { listSlotChangeRequests } from '../services/slot-change-request-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/slot-change-requests.css';

const STATUSES = ['Pending', 'Approved', 'Rejected', 'Withdrawn'];
const EMPTY_FILTERS = { q: '', status: '', advisor: '', course: '', from: '', to: '', page: '1' };

export default function SlotChangeRequestsStaffPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  // Req 43: an Advisor only sees their assigned students' requests, so the Advisor filter would
  // offer only themselves. It is hidden for Advisors (and ignored in the URL); the Coordinator keeps it (Req 45).
  const showAdvisorFilter = user.role !== 'advisor';
  const filters = Object.fromEntries(Object.keys(EMPTY_FILTERS).map((key) => [key, key === 'advisor' && !showAdvisorFilter ? '' : params.get(key) ?? EMPTY_FILTERS[key]]));
  const { data, status, error, retry } = useResource(listSlotChangeRequests, [filters]);
  const hasFilters = Object.entries(filters).some(([key, value]) => key !== 'page' && value !== '');
  const advisorOptions = data?.filterOptions?.advisor ?? [{ value: '', label: 'All advisors' }];
  const courseOptions = data?.filterOptions?.course ?? [{ value: '', label: 'All courses' }];
  const statusOptions = [{ value: '', label: 'All statuses' }, ...STATUSES.map((value) => ({ value, label: value }))];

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

  const columns = [
    {
      key: 'student',
      label: 'Student',
      render: (row) => <><strong>{row.student.fullName}</strong><div className="muted">{row.student.studentId}</div></>,
    },
    { key: 'course', label: 'Course', render: (row) => <span className="course-code">{row.currentSlot?.course?.code ?? 'Not available'}</span> },
    {
      key: 'slot',
      label: 'Group',
      render: (row) => {
        const slot = row.currentSlot;
        const session = slot?.sessions?.[0];
        if (!slot) return 'Not available';
        return <><strong>{slot.type} {slot.groupNumber}</strong><div className="muted">{session ? `${session.day} ${session.startTime}–${session.endTime}` : 'Not available'}</div></>;
      },
    },
    { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
    { key: 'advisor', label: 'Advisor', render: (row) => row.advisor?.fullName ?? 'Not available' },
    { key: 'createdAt', label: 'Submitted', render: (row) => <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time> },
    {
      key: 'open',
      label: <span className="sr-only">Open</span>,
      render: (row) => (
        <Link
          className="button button-quiet"
          to={`/slot-change-requests/${encodeURIComponent(row.id)}`}
          aria-label={`Open ${row.student.fullName}'s ${row.currentSlot?.course?.code ?? 'course'} ${row.currentSlot ? `${row.currentSlot.type} ${row.currentSlot.groupNumber}` : ''} request`}
        >
          Open<ArrowRight size={15} aria-hidden="true" />
        </Link>
      ),
    },
  ];
  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section className="page-stack" aria-label="Slot-change requests">
      <PageHeading
        eyebrow="Requests"
        title="Slot-change requests"
        description={user.role === 'advisor'
          ? 'Review requests from students currently assigned to you.'
          : 'Review slot-change requests from advising students.'}
        backTo="/"
        backLabel="Back to overview"
      />
      <section className="panel">
        <FilterBar
          search={filters.q}
          onSearch={(value) => change('q', value)}
          searchLabel="Search requests"
          placeholder="Student ID, name or course code"
          filters={[
            { key: 'status', label: 'Status', value: filters.status, options: statusOptions },
            ...(showAdvisorFilter ? [{ key: 'advisor', label: 'Advisor', value: filters.advisor, options: advisorOptions }] : []),
            { key: 'course', label: 'Course', value: filters.course, options: courseOptions },
            { key: 'from', label: 'Submitted from', value: filters.from, type: 'date', group: 'Submission dates' },
            { key: 'to', label: 'Submitted to', value: filters.to, type: 'date', group: 'Submission dates' },
          ]}
          onFilterChange={change}
          onClear={hasFilters ? clearFilters : undefined}
        />
        <ResourceState status={status} error={error} onRetry={retry}>
          {data && <>
            <div className="data-table-summary">
              <p className="muted" role="status">Showing {data.items.length} of {data.total} requests.</p>
              <nav className="pagination" aria-label="Slot-change request pages">
                <button type="button" className="button button-secondary" disabled={data.page <= 1} onClick={() => change('page', String(data.page - 1))}>Previous page</button>
                <span>Page {data.page} of {pageCount}</span>
                <button type="button" className="button button-secondary" disabled={data.page >= pageCount} onClick={() => change('page', String(data.page + 1))}>Next page</button>
              </nav>
            </div>
            <DataTable
              columns={columns}
              rows={data.items}
              rowTo={(row) => `/slot-change-requests/${encodeURIComponent(row.id)}`}
              caption="Slot-change requests"
              emptyTitle={hasFilters ? 'No requests match these filters' : 'No slot-change requests yet'}
              emptyDescription={hasFilters ? 'Try a different search or clear the filters.' : 'Requests appear here after advising students submit them.'}
            />
          </>}
        </ResourceState>
      </section>
    </section>
  );
}

export { default as SlotChangeRequestDetailPage } from './slot-change-request-detail-page.jsx';
