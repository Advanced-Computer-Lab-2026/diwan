import { useState } from 'react';
import { ArrowLeftRight, ArrowRight, Undo2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import ConfirmationDialog from './confirmation-dialog.jsx';
import { DataTable } from './data-table.jsx';
import { ResourceState } from './resource-state.jsx';
import { StatusBadge } from './status-badge.jsx';
import { SwapChanges, SwapGroupSchedule, swapGroupName } from './swap-group-schedule.jsx';
import { WithdrawSwapDialog, swapGroupList } from './swap-status.jsx';
import { formatDateTime } from '../utils/format.js';

// The "Requests for your group" and "My requests" tabs of the schedule swaps page (pages/swap-groups-page.jsx).
// tabs: the tab bar, shown at the top of the first panel

const STATUS_HELP = 'Open: waiting for a student to accept it. Completed: the swap happened. Withdrawn: cancelled by the student who asked. Expired: the swap deadline passed first.';

// Req 36-37: other students' anonymous requests that ask for this student's group
export function OpenRequests({ tabs, resource, current, ownOpen, onComplete }) {
  const [selectedId, setSelectedId] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const items = resource.data?.items ?? [];
  const selected = items.find((item) => item.id === selectedId) ?? items[0];

  function review(requestId) {
    setSelectedId(requestId);
    // Bring the preview into view and remount it (key below) so switching requests is obvious
    requestAnimationFrame(() => {
      document.getElementById('swap-open-changes')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  const columns = [
    { key: 'currentGroup', label: 'They offer', render: (row) => swapGroupName(row.currentGroup) },
    { key: 'desiredGroups', label: 'They would accept', render: (row) => swapGroupList(row.desiredGroups) },
    { key: 'createdAt', label: 'Submitted', render: (row) => <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time> },
    {
      key: 'view',
      label: <span className="sr-only">Review</span>,
      render: (row) => {
        const active = row.id === selected?.id;
        return (
          <button
            type="button"
            className={`button ${active ? 'button-secondary' : 'button-quiet'}`}
            aria-pressed={active}
            aria-current={active ? 'true' : undefined}
            onClick={() => review(row.id)}
          >
            {active ? 'Selected' : 'Review'}
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        );
      },
    },
  ];

  if (resource.status !== 'success') {
    return <><section className="panel">{tabs}</section><ResourceState status={resource.status} error={resource.error} onRetry={resource.retry} /></>;
  }

  return (
    <>
      <section className="panel" aria-labelledby="swap-open">
        {tabs}
        <h2 id="swap-open">Requests for your group</h2>
        <p className="muted swap-requests-summary-line">
          Students in other groups who would take your group. Accepting moves you into their group and them into yours.
        </p>
        {ownOpen && items.length > 0 && (
          <div className="notice notice-warning swap-requests-notice" role="status">
            You have your own open swap request, so you cannot accept another one yet. Withdraw it in the summary above first.
          </div>
        )}
        <DataTable
          caption="Swap requests for your group"
          columns={columns}
          rows={items}
          rowClassName={(row) => (row.id === selected?.id ? 'swap-requests-row-selected' : undefined)}
          emptyTitle="No swap requests for your group yet"
          emptyDescription="A request appears here when a student with exactly your courses asks for your group before the swap deadline. This page refreshes when you come back to it."
        />
      </section>
      {selected && (
        <div key={selected.id} className="swap-requests-preview">
          <section className="panel" aria-labelledby="swap-open-changes">
            <div className="panel-header">
              <h2 id="swap-open-changes">If you accept: you move to {swapGroupName(selected.currentGroup)}</h2>
              <button type="button" className="button button-primary" disabled={Boolean(ownOpen)} onClick={() => setConfirming(true)}>
                <ArrowLeftRight size={16} aria-hidden="true" />Accept swap
              </button>
            </div>
            {current && <SwapChanges current={current} target={selected.currentGroup} caption={`What changes if you accept the swap into ${swapGroupName(selected.currentGroup)}`} />}
          </section>
          <SwapGroupSchedule group={selected.currentGroup} title={`Schedule offered: ${swapGroupName(selected.currentGroup)}`} />
          <ConfirmationDialog
            open={confirming}
            title="Accept this swap?"
            confirmLabel="Accept swap"
            tone="primary"
            onCancel={() => setConfirming(false)}
            onConfirm={() => onComplete(selected, () => { setConfirming(false); setSelectedId(null); })}
          >
            <p>
              You move into {swapGroupName(selected.currentGroup)} with every lecture, tutorial and lab shown, and the other
              student takes your group. Your courses stay the same. A completed swap cannot be undone.
            </p>
          </ConfirmationDialog>
        </div>
      )}
    </>
  );
}

// Req 38-39: the student's own requests and the ones they accepted
export function MyRequests({ tabs, resource, onWithdraw }) {
  const [withdrawing, setWithdrawing] = useState(null);
  const items = resource.data?.items ?? [];

  const columns = [
    { key: 'role', label: 'Request', render: (row) => (row.submittedByYou ? 'Your request' : 'You accepted') },
    {
      key: 'groups',
      label: 'Groups',
      render: (row) => (row.submittedByYou
        ? <>You offered {swapGroupName(row.currentGroup)}<div className="muted">You asked for {swapGroupList(row.desiredGroups)}</div></>
        : <>You moved into {swapGroupName(row.currentGroup)}<div className="muted">You left {row.completedGroup ? swapGroupName(row.completedGroup) : 'Not available'}</div></>),
    },
    {
      key: 'result',
      label: 'Result',
      render: (row) => {
        if (row.status === 'Completed') return row.submittedByYou ? `You moved into ${swapGroupName(row.completedGroup)}` : 'Swap done';
        if (row.status === 'Open') return 'Waiting for a student to accept';
        return row.status === 'Expired' ? 'The deadline passed before anyone accepted' : 'You cancelled it';
      },
    },
    { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
    { key: 'createdAt', label: 'Submitted', render: (row) => <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time> },
    {
      key: 'actions',
      label: <span className="sr-only">Actions</span>,
      render: (row) => (row.submittedByYou && row.status === 'Open'
        ? <button type="button" className="button button-quiet" onClick={() => setWithdrawing(row)}><Undo2 size={15} aria-hidden="true" />Withdraw request</button>
        : null),
    },
  ];

  if (resource.status !== 'success') {
    return <><section className="panel">{tabs}</section><ResourceState status={resource.status} error={resource.error} onRetry={resource.retry} /></>;
  }

  return (
    <section className="panel" aria-labelledby="swap-mine">
      {tabs}
      <h2 id="swap-mine">My requests</h2>
      <p className="muted swap-requests-summary-line">{STATUS_HELP}</p>
      <DataTable
        caption="My swap requests"
        columns={columns}
        rows={items}
        emptyTitle="No swap requests yet"
        emptyDescription="Requests you submit in Request a swap, and requests you accept for another student, appear here."
      />
      <WithdrawSwapDialog open={Boolean(withdrawing)} onCancel={() => setWithdrawing(null)} onConfirm={() => onWithdraw(withdrawing, () => setWithdrawing(null))} />
      <p className="muted swap-requests-summary-line">
        After a swap, your new classes are on your <Link to="/schedule">weekly schedule</Link>.
      </p>
    </section>
  );
}
