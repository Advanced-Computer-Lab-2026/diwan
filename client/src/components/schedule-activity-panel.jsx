import { DataTable } from './data-table.jsx';
import { ResourceState } from './resource-state.jsx';
import { StatusBadge } from './status-badge.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getStudentScheduleActivities } from '../services/schedule-activity-service.js';
import { formatDateTime } from '../utils/format.js';

const COLUMNS = [
  { key: 'action', label: 'Action', render: (row) => <StatusBadge status={row.action} /> },
  { key: 'scheduleVersion', label: 'Schedule version', render: (row) => row.scheduleVersion },
  { key: 'staffName', label: 'Staff name', render: (row) => row.staff?.fullName ?? 'Not available' },
  { key: 'staffEmail', label: 'Staff email', render: (row) => row.staff?.email ?? 'Not available' },
  { key: 'staffRole', label: 'Staff role', render: (row) => row.staff?.role ?? 'Not available' },
  { key: 'createdAt', label: 'Date and time', render: (row) => <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time> },
  { key: 'reason', label: 'Reopening reason', render: (row) => row.reason ?? 'Not available' },
];

export default function ScheduleActivityPanel({ studentId }) {
  const { data, status, error, retry } = useResource(getStudentScheduleActivities, [studentId]);
  return (
    <section className="panel">
      <div className="panel-header"><h2>Schedule activity</h2></div>
      <ResourceState status={status} error={error} onRetry={retry}>
        {data && (
          <DataTable
            columns={COLUMNS}
            rows={data.items}
            caption="Schedule activity for this student"
            emptyTitle="No schedule activity yet"
            emptyDescription="Processed and reopened schedule actions will appear here."
          />
        )}
      </ResourceState>
    </section>
  );
}
