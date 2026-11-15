import { DataTable } from './data-table.jsx';
import { StatusBadge } from './status-badge.jsx';
import { formatCreditHours, formatDateTime, formatEgp } from '../utils/format.js';

const COURSE_COLUMNS = [
  { key: 'code', label: 'Code', render: (row) => <span className="course-code">{row.code}</span> },
  { key: 'name', label: 'Course' },
  { key: 'hours', label: 'Credit hours', render: (row) => formatCreditHours(row.creditHours) },
  { key: 'type', label: 'Type', render: (row) => (row.isRepeated ? 'Repeated' : 'New') },
  { key: 'price', label: 'Price per hour', render: (row) => formatEgp(row.pricePerHour) },
  { key: 'subtotal', label: 'Subtotal', render: (row) => formatEgp(row.subtotal) },
];

const HISTORY_COLUMNS = [
  { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
  { key: 'actor', label: 'By', render: (row) => row.actor ?? 'System' },
  { key: 'note', label: 'Note', render: (row) => row.note || 'Not available' },
  { key: 'at', label: 'Date', render: (row) => <time dateTime={row.at}>{formatDateTime(row.at)}</time> },
];

// The courses, cost and history of one request (req 84, 95)
export default function ExtraHoursRequestDetails({ request }) {
  return (
    <>
      <section className="panel">
        <div className="panel-header"><h2>Requested courses</h2></div>
        <DataTable caption="Requested courses" columns={COURSE_COLUMNS} rows={request.courses} />
        <p className="schedule-total">{formatCreditHours(request.totalHours)}, total cost <strong>{formatEgp(request.totalCost)}</strong></p>
      </section>
      <section className="panel">
        <div className="panel-header"><h2>Status and decision history</h2></div>
        <DataTable caption="Status and decision history" columns={HISTORY_COLUMNS} rows={request.history} rowKey="key" />
      </section>
    </>
  );
}
