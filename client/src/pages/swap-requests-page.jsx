import { useState } from 'react';
import { ArrowLeftRight, ArrowRight, RefreshCw, Undo2 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { SwapChanges, SwapGroupSchedule, swapGroupName } from '../components/swap-group-schedule.jsx';
import { SwapNotice, SwapSummary, WithdrawSwapDialog, runSwapAction, swapGroupList } from '../components/swap-status.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useLiveResource } from '../hooks/use-live-resource.js';
import { completeSwapRequest, getEligibleSwapGroups, getMySwapRequests, listOpenSwapRequests, withdrawSwapRequest } from '../services/swap-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/schedule.css';
import '../styles/swap-requests.css';

const TABS = [
  { id: 'open', label: 'Requests for your group' },
  { id: 'mine', label: 'My requests' },
];

const STATUS_HELP = 'Open: waiting for a student to accept it. Completed: the swap happened. Withdrawn: cancelled by the student who asked. Expired: the swap deadline passed first.';

// /swap-requests (req 36-39): other students' requests for your group, and your own requests
export default function SwapRequestsPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'mine' ? 'mine' : 'open';
  const eligible = useLiveResource(getEligibleSwapGroups);
  const open = useLiveResource(listOpenSwapRequests);
  const mine = useLiveResource(getMySwapRequests);
  const [notice, setNotice] = useState(null);
  const ownOpen = mine.data?.items.find((item) => item.submittedByYou && item.status === 'Open') ?? null;
  const openCount = open.data?.items.length ?? 0;

  function refresh() {
    eligible.retry();
    open.retry();
    mine.retry();
  }

  const run = (action, successText, close) => runSwapAction({ action, successText, setNotice, close, refresh });
  const withdraw = (request, close) => run(
    () => withdrawSwapRequest(user, request.id),
    'Your swap request was withdrawn. You can submit a new one on the schedule swaps page before the deadline.',
    close,
  );

  const tabs = (
    <div className="tabs" role="tablist" aria-label="Swap request lists">
      {TABS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={tab === id}
          className="tab-button"
          onClick={() => { setNotice(null); setParams(id === 'open' ? {} : { tab: id }, { replace: true }); }}
        >
          {label}{id === 'open' && openCount > 0 ? ` (${openCount})` : ''}
        </button>
      ))}
    </div>
  );

  return (
    <section className="page-stack schedule-page" aria-label="Swap requests">
      <PageHeading
        eyebrow="Scheduling"
        title="Swap requests"
        description="Accept another student's request to exchange your whole schedule with theirs, or follow your own. Who asked is never shown."
        backTo="/swaps"
        backLabel="Back to schedule swaps"
        actions={<button type="button" className="button button-secondary" onClick={refresh}><RefreshCw size={16} aria-hidden="true" />Refresh</button>}
      />
      <SwapNotice notice={notice} />
      {eligible.status === 'success' && (
        <SwapSummary
          data={eligible.data}
          ownOpen={ownOpen}
          openCount={openCount}
          link={ownOpen ? null : { to: '/swaps', label: 'Request a swap' }}
          onWithdraw={withdraw}
        />
      )}
      {tab === 'open'
        ? (
          <OpenRequests
            tabs={tabs}
            resource={open}
            current={eligible.data?.currentSchedule ?? null}
            ownOpen={ownOpen}
            onComplete={(request, close) => run(
              () => completeSwapRequest(user, request.id),
              `The swap is complete. You are now in ${swapGroupName(request.currentGroup)}; your weekly schedule already shows the new classes.`,
              close,
            )}
          />
        )
        : <MyRequests tabs={tabs} resource={mine} onWithdraw={withdraw} />}
    </section>
  );
}

// Req 36-37: other students' anonymous requests that ask for this student's group
function OpenRequests({ tabs, resource, current, ownOpen, onComplete }) {
  const [selectedId, setSelectedId] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const items = resource.data?.items ?? [];
  const selected = items.find((item) => item.id === selectedId) ?? items[0];

  const columns = [
    { key: 'currentGroup', label: 'They offer', render: (row) => swapGroupName(row.currentGroup) },
    { key: 'desiredGroups', label: 'They would accept', render: (row) => swapGroupList(row.desiredGroups) },
    { key: 'createdAt', label: 'Submitted', render: (row) => <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time> },
    {
      key: 'view',
      label: <span className="sr-only">Review</span>,
      render: (row) => (
        <button type="button" className="button button-quiet" aria-pressed={row.id === selected?.id} onClick={() => setSelectedId(row.id)}>
          {row.id === selected?.id ? 'Reviewing' : 'Review'}<ArrowRight size={15} aria-hidden="true" />
        </button>
      ),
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
          emptyTitle="No swap requests for your group yet"
          emptyDescription="A request appears here when a student with exactly your courses asks for your group before the swap deadline. This page refreshes when you come back to it."
        />
      </section>
      {selected && (
        <>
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
        </>
      )}
    </>
  );
}

// Req 38-39: the student's own requests and the ones they accepted
function MyRequests({ tabs, resource, onWithdraw }) {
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
        emptyDescription="Requests you submit on the schedule swaps page, and requests you accept for another student, appear here."
      />
      <WithdrawSwapDialog open={Boolean(withdrawing)} onCancel={() => setWithdrawing(null)} onConfirm={() => onWithdraw(withdrawing, () => setWithdrawing(null))} />
      <p className="muted swap-requests-summary-line">
        After a swap, your new classes are on your <Link to="/schedule">weekly schedule</Link>.
      </p>
    </section>
  );
}
