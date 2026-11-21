import { DataTable } from './data-table.jsx';
import { ResourceState } from './resource-state.jsx';
import { ENTRY_COLUMNS } from './schedule-activity-columns.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getStudentScheduleActivities } from '../services/schedule-activity-service.js';


export default function ScheduleActivityPanel({ studentId }) {
  const { data, status, error, retry } = useResource(getStudentScheduleActivities, [studentId]);
  return (
    <section className="panel">
      <div className="panel-header"><h2>Schedule activity</h2></div>
      <ResourceState status={status} error={error} onRetry={retry}>
        {data && (
          <DataTable
            columns={ENTRY_COLUMNS}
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
