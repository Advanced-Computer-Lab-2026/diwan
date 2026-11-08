import { useState } from 'react';
import { Undo2 } from 'lucide-react';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getMySlotChangeRequests, withdrawSlotChangeRequest } from '../services/slot-change-request-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/slot-change-requests.css';

function SlotSummary({ slot }) {
  if (!slot) return 'Not available';
  return (
    <div className="slot-change-request-slot">
      <strong><span className="course-code">{slot.course?.code ?? 'Not available'}</span> {slot.type} {slot.groupNumber}</strong>
      {slot.sessions.length > 0 && (
        <ul>
          {slot.sessions.map((session) => (
            <li key={`${session.day}-${session.startTime}`}>
              {session.day}, {session.startTime}–{session.endTime}, room {session.room}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const COLUMNS = [
  { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
  { key: 'currentSlot', label: 'Requested slot', render: (row) => <SlotSummary slot={row.currentSlot} /> },
  { key: 'replacementSlot', label: 'Approved replacement', render: (row) => <SlotSummary slot={row.replacementSlot} /> },
  { key: 'note', label: 'Your preference', render: (row) => row.note || 'Not available' },
  { key: 'responseNote', label: 'Staff response', render: (row) => row.responseNote || 'Not available' },
  {
    key: 'createdAt',
    label: 'Submitted',
    render: (row) => <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time>,
  },
  {
    key: 'withdraw',
    label: 'Action',
    render: (row, onWithdraw) => row.status === 'Pending' && (
      <button
        type="button"
        className="button button-quiet"
        aria-label={`Withdraw request for ${row.currentSlot?.course?.code ?? 'course'}`}
        onClick={() => onWithdraw(row)}
      >
        <Undo2 size={15} aria-hidden="true" />Withdraw
      </button>
    ),
  },
];

export default function SlotChangeRequestsPage() {
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(getMySlotChangeRequests, []);
  const [withdrawTarget, setWithdrawTarget] = useState(null);
  const [message, setMessage] = useState('');

  const columns = COLUMNS.map((column) => column.key === 'withdraw'
    ? { ...column, render: (row) => column.render(row, setWithdrawTarget) }
    : column);

  async function confirmWithdrawal() {
    await withdrawSlotChangeRequest(user, withdrawTarget.id);
    setWithdrawTarget(null);
    setMessage('Your slot-change request was withdrawn. You can submit another request while your schedule is ready for review and before the advising deadline.');
    retry();
  }

  return (
    <section className="page-stack" aria-label="My slot-change requests">
      <PageHeading
        eyebrow="Requests"
        title="My slot-change requests"
        description="View each request, any staff response, and an approved replacement slot. Only pending requests can be withdrawn."
        backTo="/schedule"
        backLabel="Back to my schedule"
      />
      {message && <div className="notice" role="status">{message}</div>}
      <section className="panel">
        <ResourceState status={status} error={error} onRetry={retry}>
          {data && (
            <DataTable
              columns={columns}
              rows={data.items}
              caption="My slot-change requests"
              emptyTitle="No slot-change requests yet"
              emptyDescription="Requests appear here after you submit one."
            />
          )}
        </ResourceState>
      </section>
      <ConfirmationDialog
        open={Boolean(withdrawTarget)}
        title="Withdraw this request?"
        confirmLabel="Withdraw request"
        tone="danger"
        onCancel={() => setWithdrawTarget(null)}
        onConfirm={confirmWithdrawal}
      >
        <p>This request will be marked Withdrawn and cannot be reopened.</p>
      </ConfirmationDialog>
    </section>
  );
}
