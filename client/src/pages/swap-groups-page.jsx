import { useState } from 'react';
import { RefreshCw, Send } from 'lucide-react';
import { Link } from 'react-router-dom';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { SwapChanges, SwapGroupSchedule, swapGroupName } from '../components/swap-group-schedule.jsx';
import { SwapNotice, SwapSummary, runSwapAction, swapGroupList } from '../components/swap-status.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useLiveResource } from '../hooks/use-live-resource.js';
import { createSwapRequest, getEligibleSwapGroups, getMySwapRequests, listOpenSwapRequests, withdrawSwapRequest } from '../services/swap-service.js';
import { formatDate } from '../utils/format.js';
import '../styles/schedule.css';
import '../styles/swap-requests.css';

// /swaps (req 34-35): the groups a normal student can swap into, what each changes, and the request form
export default function SwapGroupsPage() {
  const { user } = useAuth();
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

  let body;
  // 404 = no current term or not in a study group yet: show the server's message, not an error
  if (eligible.status === 'error' && eligible.error.status === 404) {
    body = <ResourceState status="success" empty emptyTitle="No study group yet" emptyDescription={`${eligible.error.message}. Swaps become available once your study-group schedule is processed.`} />;
  } else if (eligible.status !== 'success') {
    body = <ResourceState status={eligible.status} error={eligible.error} onRetry={eligible.retry} />;
  } else {
    body = (
      <>
        <SwapNotice notice={notice} />
        <SwapSummary
          data={eligible.data}
          ownOpen={ownOpen}
          openCount={openCount}
          link={{ to: openCount > 0 ? '/swap-requests' : '/swap-requests?tab=mine', label: openCount > 0 ? 'See requests for your group' : 'See my requests' }}
          onWithdraw={(request, close) => run(
            () => withdrawSwapRequest(user, request.id),
            'Your swap request was withdrawn. You can submit a new one below before the swap deadline.',
            close,
          )}
        />
        <RequestSwap
          data={eligible.data}
          ownOpen={ownOpen}
          onSubmit={(desiredTemplateIds, close) => run(
            () => createSwapRequest(user, { desiredTemplateIds }),
            'Your swap request is open. Students in the groups you chose can now accept it; follow it on the swap requests page.',
            close,
          )}
        />
      </>
    );
  }

  return (
    <section className="page-stack schedule-page" aria-label="Schedule swaps">
      <PageHeading
        eyebrow="Scheduling"
        title="Schedule swaps"
        description="Ask to swap your whole study group with a group that has exactly the same courses. You can have one open request at a time, and your name is never shown."
        backTo="/"
        backLabel="Back to overview"
        actions={(
          <>
            <button type="button" className="button button-secondary" onClick={refresh}><RefreshCw size={16} aria-hidden="true" />Refresh</button>
            <Link className="button button-secondary" to="/swap-requests">Swap requests</Link>
          </>
        )}
      />
      {body}
    </section>
  );
}

// Req 34-35: choose the groups you would accept and see what each one changes for you
function RequestSwap({ data, ownOpen, onSubmit }) {
  const [desired, setDesired] = useState([]);
  const [previewId, setPreviewId] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const preview = data.groups.find((g) => g.id === previewId) ?? data.groups[0];
  const chosen = data.groups.filter((g) => desired.includes(g.id));

  function toggle(id) {
    setDesired((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));
  }

  let body;
  if (data.groups.length === 0) {
    body = <p className="muted">No other published study group this term has exactly the same courses as yours, so there is nothing to swap with yet.</p>;
  } else if (ownOpen) {
    body = (
      <div className="notice" role="status">
        You already have an open swap request for {swapGroupList(ownOpen.desiredGroups)}. You can have only one at a time:
        withdraw it in the summary above to ask for different groups, or <Link to="/swap-requests?tab=mine">follow it on the swap requests page</Link>.
      </div>
    );
  } else if (!data.swapOpen) {
    body = <p className="muted">The swap deadline (<time dateTime={data.swapDeadline}>{formatDate(data.swapDeadline)}</time>) has passed, so new swap requests are closed.</p>;
  } else {
    body = (
      <>
        <ol className="swap-requests-steps">
          <li>Tick every group you would accept. The preview below shows what each one changes for you.</li>
          <li>Submit. Your whole group ({swapGroupName(data.currentGroup)}) is offered; your name is never shown.</li>
          <li>The first student from a chosen group who accepts swaps every lecture, tutorial and lab with you.</li>
        </ol>
        <fieldset className="swap-requests-choices">
          <legend className="swap-requests-legend">Groups you would accept</legend>
          {data.groups.map((g) => (
            <label key={g.id} className="swap-requests-choice" htmlFor={`desired-${g.id}`}>
              <input id={`desired-${g.id}`} type="checkbox" checked={desired.includes(g.id)} onChange={() => toggle(g.id)} />
              {swapGroupName(g)}
            </label>
          ))}
        </fieldset>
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
              <div className="filter-bar">
                <div className="filter-select">
                  <label htmlFor="swap-group">Group to preview</label>
                  <select id="swap-group" value={preview.id} onChange={(event) => setPreviewId(event.target.value)}>
                    {data.groups.map((g) => <option key={g.id} value={g.id}>{swapGroupName(g)}</option>)}
                  </select>
                </div>
              </div>
            )}
            <SwapChanges current={data.currentSchedule} target={preview} caption={`What changes if you move to ${swapGroupName(preview)}`} />
          </section>
          <SwapGroupSchedule group={preview} title={`Weekly schedule of ${swapGroupName(preview)}`} />
        </>
      )}
    </>
  );
}
