import { useState } from 'react';
import { ArrowRight, Plus, RefreshCw, Send, X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { SwapChanges, SwapGroupSchedule, courseGroupDeltas, swapGroupName } from '../components/swap-group-schedule.jsx';
import { MyRequests, OpenRequests } from '../components/swap-request-lists.jsx';
import { SwapNotice, SwapSummary, runSwapAction, swapGroupList } from '../components/swap-status.jsx';
import { DAYS } from '../components/weekly-grid.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useLiveResource } from '../hooks/use-live-resource.js';
import { completeSwapRequest, createSwapRequest, getEligibleSwapGroups, getMySwapRequests, listOpenSwapRequests, withdrawSwapRequest } from '../services/swap-service.js';
import { formatDate, formatGroupName } from '../utils/format.js';
import '../styles/schedule.css';
import '../styles/swap-requests.css';

const TABS = [
  { id: 'request', label: 'Request a swap' },
  { id: 'open', label: 'Requests for your group' },
  { id: 'mine', label: 'My requests' },
];

// Short lists need no search; longer ones get a group-number search and a day-off filter
const FILTER_FROM = 7;
const DAY_OFF_OPTIONS = [{ value: '', label: 'Any day' }, ...DAYS.map((day) => ({ value: day, label: day }))];

const daysOffText = (daysOff) => (daysOff.length > 0 ? daysOff.join(', ') : 'None');

// "2", "t2", "tutorial 2" or "group 1" all find Group 1 · Tutorial 2
function matchesGroup(group, q) {
  const text = q.trim().toLowerCase();
  if (!text) return true;
  if (/^\d+$/.test(text)) return String(group.tutorialGroup) === text || String(group.lectureGroup) === text;
  return formatGroupName(group).toLowerCase().includes(text) || `t${group.tutorialGroup}` === text.replace(/\s/g, '');
}

// /swaps (req 34-39): the student's swap status once, then three tabs:
// request a swap (?tab absent), requests for your group (?tab=open) and my requests (?tab=mine)
export default function SwapGroupsPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(({ id }) => id === params.get('tab')) ? params.get('tab') : 'request';
  const eligible = useLiveResource(getEligibleSwapGroups);
  const open = useLiveResource(listOpenSwapRequests);
  const mine = useLiveResource(getMySwapRequests);
  const [notice, setNotice] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const ownOpen = mine.data?.items.find((item) => item.submittedByYou && item.status === 'Open') ?? null;
  const openCount = open.data?.items.length ?? 0;

  // Silent reload after Accept / Withdraw / Submit; the action's own notice is the feedback
  function reload() {
    eligible.retry();
    open.retry();
    mine.retry();
  }

  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    setNotice(null);
    try {
      await Promise.all([
        getEligibleSwapGroups(user),
        listOpenSwapRequests(user),
        getMySwapRequests(user),
      ]);
      reload();
      setNotice({ tone: 'success', text: 'Swap lists were refreshed. Open requests and your status now show the latest information.' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      if (error.name !== 'AbortError') {
        setNotice({ tone: 'warning', text: `${error.message}. Try Refresh again.` });
      }
    } finally {
      setRefreshing(false);
    }
  }

  function showTab(id) {
    setNotice(null);
    setParams(id === 'request' ? {} : { tab: id }, { replace: true });
  }

  const run = (action, successText, close) => runSwapAction({ action, successText, setNotice, close, refresh: reload });
  const withdraw = (request, close) => run(
    () => withdrawSwapRequest(user, request.id),
    'Your swap request was withdrawn. You can submit a new one in Request a swap before the swap deadline.',
    close,
  );

  const tabs = (
    <div className="tabs" role="tablist" aria-label="Schedule swaps">
      {TABS.map(({ id, label }) => (
        <button key={id} type="button" role="tab" aria-selected={tab === id} className="tab-button" onClick={() => showTab(id)}>
          {label}{id === 'open' && openCount > 0 ? ` (${openCount})` : ''}
        </button>
      ))}
    </div>
  );

  let body;
  // 404 = no current term or not in a group yet: show the server's message, not an error
  if (eligible.status === 'error' && eligible.error.status === 404) {
    body = <ResourceState status="success" empty emptyTitle="No group yet" emptyDescription={`${eligible.error.message}. Swaps become available once your group schedule is processed.`} />;
  } else if (eligible.status !== 'success') {
    body = <ResourceState status={eligible.status} error={eligible.error} onRetry={eligible.retry} />;
  } else {
    let content;
    if (tab === 'open') {
      content = (
        <OpenRequests
          tabs={tabs}
          resource={open}
          current={eligible.data.currentSchedule}
          ownOpen={ownOpen}
          onComplete={(request, close) => run(
            () => completeSwapRequest(user, request.id),
            `The swap is complete. You are now in ${swapGroupName(request.currentGroup)}; your weekly schedule already shows the new classes.`,
            close,
          )}
        />
      );
    } else if (tab === 'mine') {
      content = <MyRequests tabs={tabs} resource={mine} onWithdraw={withdraw} />;
    } else {
      content = (
        <RequestSwap
          tabs={tabs}
          data={eligible.data}
          ownOpen={ownOpen}
          onShowMine={() => showTab('mine')}
          onSubmit={(desiredTemplateIds, close) => run(
            () => createSwapRequest(user, { desiredTemplateIds }),
            'Your swap request is open. Students in the groups you chose can now accept it; follow it in My requests.',
            close,
          )}
        />
      );
    }
    body = (
      <>
        <SwapSummary data={eligible.data} ownOpen={ownOpen} openCount={openCount} onWithdraw={withdraw} />
        {content}
      </>
    );
  }

  return (
    <section className="page-stack schedule-page" aria-label="Schedule swaps">
      <PageHeading
        eyebrow="Scheduling"
        title="Schedule swaps"
        description="Swap your whole group with a group that has exactly the same courses, or accept another student's request for your group. You can have one open request at a time, and names are never shown."
        backTo="/"
        backLabel="Back to overview"
        actions={(
          <button type="button" className="button button-secondary" onClick={refresh} disabled={refreshing} aria-busy={refreshing}>
            <RefreshCw size={16} aria-hidden="true" className={refreshing ? 'spinner' : undefined} />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        )}
      />
      <SwapNotice notice={notice} />
      {body}
    </section>
  );
}

// Req 34-35: every eligible group in one table (its numbers, days off and how many of your courses
// change), so the student can find groups without knowing their numbers. One group is previewed at a
// time below the table; the table stays visible read-only after the deadline or while a request is open.
function RequestSwap({ tabs, data, ownOpen, onShowMine, onSubmit }) {
  const [params, setParams] = useSearchParams();
  const [desired, setDesired] = useState([]);
  const [previewId, setPreviewId] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const canRequest = data.swapOpen && !ownOpen;
  const q = params.get('q') ?? '';
  const dayOff = DAYS.includes(params.get('dayOff')) ? params.get('dayOff') : '';
  const preview = data.groups.find((g) => g.id === previewId) ?? null;
  // In the order the student added them
  const chosen = desired.map((id) => data.groups.find((g) => g.id === id)).filter(Boolean);
  const rows = data.groups.filter((g) => matchesGroup(g, q) && (!dayOff || g.daysOff.includes(dayOff)));

  function setFilter(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  function clearFilters() {
    const next = new URLSearchParams(params);
    next.delete('q');
    next.delete('dayOff');
    setParams(next, { replace: true });
  }

  function showPreview(id) {
    setPreviewId(id);
    requestAnimationFrame(() => {
      document.getElementById('swap-preview')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function toggle(id) {
    setDesired((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));
  }

  const addButton = (group, className) => (desired.includes(group.id)
    ? (
      <button type="button" className={className} aria-label={`Remove ${swapGroupName(group)} from your choices`} onClick={() => toggle(group.id)}>
        <X size={15} aria-hidden="true" />Remove
      </button>
    )
    : (
      <button type="button" className={className} aria-label={`Add ${swapGroupName(group)}`} onClick={() => toggle(group.id)}>
        <Plus size={15} aria-hidden="true" />Add
      </button>
    ));

  const columns = [
    { key: 'group', label: 'Group', render: (row) => formatGroupName(row) },
    { key: 'daysOff', label: 'Days off', render: (row) => daysOffText(row.daysOff) },
    {
      key: 'changes',
      label: 'Changes for you',
      render: (row) => {
        const changed = courseGroupDeltas(data.currentSchedule, row).length;
        return changed === 0 ? 'Same classes' : `${changed} of ${row.courses.length} courses change groups`;
      },
    },
    {
      key: 'actions',
      label: <span className="sr-only">Actions</span>,
      render: (row) => {
        const active = row.id === preview?.id;
        return (
          <div className="swap-requests-row-actions">
            <button
              type="button"
              className={`button ${active ? 'button-secondary' : 'button-quiet'}`}
              aria-label={`Preview ${swapGroupName(row)}`}
              aria-pressed={active}
              onClick={() => showPreview(row.id)}
            >
              {active ? 'Selected' : 'Preview'}<ArrowRight size={15} aria-hidden="true" />
            </button>
            {canRequest && addButton(row, 'button button-quiet')}
          </div>
        );
      },
    },
  ];

  let status = null;
  if (ownOpen) {
    status = (
      <div className="notice swap-requests-notice" role="status">
        You already have an open swap request for {swapGroupList(ownOpen.desiredGroups)}. You can have only one at a time:
        withdraw it in the summary above to ask for different groups, or{' '}
        <button type="button" className="swap-requests-link" onClick={onShowMine}>follow it in My requests</button>.
      </div>
    );
  } else if (!data.swapOpen) {
    status = <p className="muted swap-requests-summary-line">The swap deadline (<time dateTime={data.swapDeadline}>{formatDate(data.swapDeadline)}</time>) has passed, so new swap requests are closed. You can still look at the groups.</p>;
  }

  let body;
  if (data.groups.length === 0) {
    body = <p className="muted">No other published group this term has exactly the same courses as yours, so there is nothing to swap with yet.</p>;
  } else {
    body = (
      <>
        {status}
        {canRequest && (
          <ol className="swap-requests-steps">
            <li>Find groups below by their days off and how many of your courses change. Preview one to see its week.</li>
            <li>Add every group you would accept, then submit. Your whole group ({swapGroupName(data.currentGroup)}) is offered; your name is never shown.</li>
            <li>The first student from a chosen group who accepts swaps every lecture, tutorial and lab with you.</li>
          </ol>
        )}
        <h3 className="swap-requests-legend swap-requests-groups-title">Groups you can swap into ({data.groups.length})</h3>
        <p className="muted swap-requests-summary-line">
          Every group has exactly your courses. Your days off now: {daysOffText(data.currentSchedule.daysOff)}.
        </p>
        {data.groups.length >= FILTER_FROM && (
          <FilterBar
            search={q}
            onSearch={(value) => setFilter('q', value)}
            searchLabel="Find a group"
            placeholder="Tutorial number, e.g. 8"
            filters={[{ key: 'dayOff', label: 'Day off', value: dayOff, options: DAY_OFF_OPTIONS }]}
            onFilterChange={setFilter}
            onClear={q || dayOff ? clearFilters : undefined}
          />
        )}
        <DataTable
          caption="Groups you can swap into"
          columns={columns}
          rows={rows}
          rowClassName={(row) => (row.id === preview?.id ? 'swap-requests-row-selected' : undefined)}
          emptyTitle="No groups match these filters"
          emptyDescription="Try a different search or clear the filters."
        />
        {canRequest && (
          <>
            <h3 className="swap-requests-legend swap-requests-groups-title">Your choices</h3>
            {chosen.length === 0
              ? <p className="muted">No groups added yet.</p>
              : (
                <ul className="swap-requests-chips" aria-label="Groups you would accept">
                  {chosen.map((g) => (
                    <li key={g.id} className="swap-requests-chip">
                      {swapGroupName(g)}
                      <button type="button" className="swap-requests-chip-remove" aria-label={`Remove ${swapGroupName(g)}`} onClick={() => toggle(g.id)}>
                        <X size={14} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            <div className="swap-requests-actions">
              <button type="button" className="button button-primary" disabled={desired.length === 0} onClick={() => setConfirming(true)}>
                <Send size={16} aria-hidden="true" />Submit request
              </button>
            </div>
            <ConfirmationDialog
              open={confirming}
              title="Submit this swap request?"
              confirmLabel="Submit request"
              tone="primary"
              onCancel={() => setConfirming(false)}
              onConfirm={() => onSubmit(desired, () => { setConfirming(false); setDesired([]); })}
            >
              <p>
                Your whole schedule in {swapGroupName(data.currentGroup)} will be offered to students in {swapGroupList(chosen)}.
                The first one to accept swaps every lecture, tutorial and lab with you. Your name is not shown to them,
                and you can withdraw the request while it is open.
              </p>
            </ConfirmationDialog>
          </>
        )}
      </>
    );
  }

  return (
    <>
      <section className="panel" aria-labelledby="swap-request-form">
        {tabs}
        <h2 id="swap-request-form">Request a swap</h2>
        {body}
      </section>
      {preview && (
        <div key={preview.id} className="swap-requests-preview">
          <section className="panel" aria-labelledby="swap-preview">
            <div className="panel-header">
              <h2 id="swap-preview">Preview: what changes if you move to {swapGroupName(preview)}</h2>
              {canRequest && addButton(preview, 'button button-secondary')}
            </div>
            <SwapChanges current={data.currentSchedule} target={preview} caption={`What changes if you move to ${swapGroupName(preview)}`} />
          </section>
          <SwapGroupSchedule group={preview} title={`Weekly schedule of ${swapGroupName(preview)}`} />
        </div>
      )}
    </>
  );
}
