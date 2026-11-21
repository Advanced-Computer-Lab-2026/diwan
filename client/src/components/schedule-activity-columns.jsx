import { Badge } from './badge.jsx';
import { StatusBadge } from './status-badge.jsx';
import { formatDateTime } from '../utils/format.js';

// Req 123: the columns of a schedule activity entry, shared by the history page and the student panel.
// Related fields sit in one cell (staff name, GUC email and role) so the table fits without wrapping.

const ROLE_LABELS = { advisor: 'Advisor', coordinator: 'Coordinator', admin: 'Administrator' };

export const STUDENT_COLUMN = {
  key: 'student',
  label: 'Student',
  render: (row) => (
    <div className="schedule-activity-cell">
      <span>{row.student.fullName}</span>
      <span className="muted">{row.student.studentId}</span>
    </div>
  ),
};

export const ENTRY_COLUMNS = [
  { key: 'action', label: 'Action', render: (row) => <StatusBadge status={row.action} /> },
  { key: 'scheduleVersion', label: 'Version', render: (row) => row.scheduleVersion },
  {
    key: 'staff',
    label: 'Staff',
    render: (row) => (row.staff
      ? (
        <div className="schedule-activity-cell">
          <span>{row.staff.fullName} <Badge>{ROLE_LABELS[row.staff.role] ?? row.staff.role}</Badge></span>
          <span className="muted">{row.staff.email}</span>
        </div>
      )
      : 'Not available'),
  },
  { key: 'createdAt', label: 'Date and time', render: (row) => <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time> },
  // A processing has no reason; only reopenings need one (req 82)
  { key: 'reason', label: 'Reopening reason', render: (row) => (row.reason ?? <span className="muted" aria-label="No reason (not a reopening)">—</span>) },
];
