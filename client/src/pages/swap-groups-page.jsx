import { useState } from 'react';
import { RefreshCw, Send, X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { SwapGroupPicker } from '../components/swap-group-picker.jsx';
import { SwapChanges, SwapGroupSchedule, swapGroupName } from '../components/swap-group-schedule.jsx';
import { MyRequests, OpenRequests } from '../components/swap-request-lists.jsx';
import { SwapNotice, SwapSummary, runSwapAction, swapGroupList } from '../components/swap-status.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useLiveResource } from '../hooks/use-live-resource.js';
import { completeSwapRequest, createSwapRequest, getEligibleSwapGroups, getMySwapRequests, listOpenSwapRequests, withdrawSwapRequest } from '../services/swap-service.js';
import { formatDate } from '../utils/format.js';
import '../styles/schedule.css';
import '../styles/swap-requests.css';

const TABS = [
  { id: 'request', label: 'Request a swap' },
  { id: 'open', label: 'Requests for your group' },
  { id: 'mine', label: 'My requests' },
];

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
  const ownOpen = mine.data?.items.find((item) => item.submittedByYou && item.status === 'Open') ?? null;
  const openCount = open.data?.items.length ?? 0;

  function refresh() {
    eligible.retry();
    open.retry();
    mine.retry();
  }

  function showTab(id) {
    setNotice(null);
    setParams(id === 'request' ? {} : { tab: id }, { replace: true });
  }

  const run = (action, successText, close) => runSwapAction({ action, successText, setNotice, close, refresh });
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
        <SwapNotice notice={notice} />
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
        actions={<button type="button" className="button button-secondary" onClick={refresh}><RefreshCw size={16} aria-hidden="true" />Refresh</button>}
      />
      {body}
    </section>
  );
}

// Req 34-35: choose the groups you would accept and see what each one changes for you
function RequestSwap({ tabs, data, ownOpen, onShowMine, onSubmit }) {
  const [desired, setDesired] = useState([]);
  const [previewId, setPreviewId] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const preview = data.groups.find((g) => g.id === previewId) ?? data.groups[0];
  // In the order the student added them
  const chosen = desired.map((id) => data.groups.find((g) => g.id === id)).filter(Boolean);

  function add(group) {
    setDesired((current) => [...current, group.id]);
    setPreviewId(group.id); // show what the group just added changes
  }

  function remove(id) {
    setDesired((current) => current.filter((value) => value !== id));
  }

  let body;
  if (data.groups.length === 0) {
    body = <p className="muted">No other published group this term has exactly the same courses as yours, so there is nothing to swap with yet.</p>;
  } else if (ownOpen) {
    body = (
      <div className="notice" role="status">
        You already have an open swap request for {swapGroupList(ownOpen.desiredGroups)}. You can have only one at a time:
        withdraw it in the summary above to ask for different groups, or{' '}
        <button type="button" className="swap-requests-link" onClick={onShowMine}>follow it in My requests</button>.
      </div>
    );
  } else if (!data.swapOpen) {
    body = <p className="muted">The swap deadline (<time dateTime={data.swapDeadline}>{formatDate(data.swapDeadline)}</time>) has passed, so new swap requests are closed.</p>;
  } else {
    body = (
      <>
        <ol className="swap-requests-steps">
          <li>Add every group you would accept by typing its group and tutorial number. The preview below shows what each one changes for you.</li>
          <li>Submit. Your whole group ({swapGroupName(data.currentGroup)}) is offered; your name is never shown.</li>
          <li>The first student from a chosen group who accepts swaps every lecture, tutorial and lab with you.</li>
        </ol>
        <h3 className="swap-requests-legend">Add a group you would accept</h3>
        <SwapGroupPicker id="swap-add" label="Add a group you would accept" actionLabel="Add" groups={data.groups} taken={desired} onPick={add} />
        <h3 className="swap-requests-legend">Your choices</h3>
        {chosen.length === 0
          ? <p className="muted">No groups added yet.</p>
          : (
            <ul className="swap-requests-chips" aria-label="Groups you would accept">
              {chosen.map((g) => (
                <li key={g.id} className="swap-requests-chip">
                  {swapGroupName(g)}
                  <button type="button" className="swap-requests-chip-remove" aria-label={`Remove ${swapGroupName(g)}`} onClick={() => remove(g.id)}>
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
        <>
          <section className="panel" aria-labelledby="swap-preview">
            <div className="panel-header">
              <h2 id="swap-preview">Preview: what changes if you move to {swapGroupName(preview)}</h2>
            </div>
            {data.groups.length > 1 && (
              <SwapGroupPicker id="swap-preview-pick" label="Preview another group" actionLabel="Preview" groups={data.groups} onPick={(g) => setPreviewId(g.id)} />
            )}
            <SwapChanges current={data.currentSchedule} target={preview} caption={`What changes if you move to ${swapGroupName(preview)}`} />
          </section>
          <SwapGroupSchedule group={preview} title={`Weekly schedule of ${swapGroupName(preview)}`} />
        </>
      )}
    </>
  );
}
