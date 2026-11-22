import { useState } from 'react';
import { ArrowRight, Undo2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import ConfirmationDialog from './confirmation-dialog.jsx';
import { swapGroupName } from './swap-group-schedule.jsx';
import { formatDate } from '../utils/format.js';

export const swapGroupList = (groups) => groups.map(swapGroupName).join(' or ') || 'Not available';

// Req 37-39: runs a confirmed swap action. When the request changed since the page loaded (409),
// the dialog closes, the page reloads and the notice explains what happened instead of a stale screen.
export async function runSwapAction({ action, successText, setNotice, close, refresh }) {
  try {
    await action();
    setNotice({ tone: 'success', text: successText });
  } catch (error) {
    if (error.status !== 409) throw error;
    setNotice({ tone: 'warning', text: `${error.message}. The page now shows the latest information.` });
  }
  close();
  // The message is at the top of the page: bring it into view after Submit, Accept or Withdraw
  window.scrollTo({ top: 0, behavior: 'smooth' });
  refresh();
}

export function SwapNotice({ notice }) {
  if (!notice) return null;
  return notice.tone === 'success'
    ? <div className="notice" role="status">{notice.text}</div>
    : <div className="notice notice-warning" role="alert">{notice.text}</div>;
}

export function WithdrawSwapDialog({ open, onCancel, onConfirm }) {
  return (
    <ConfirmationDialog open={open} title="Withdraw this swap request?" confirmLabel="Withdraw request" tone="danger" onCancel={onCancel} onConfirm={onConfirm}>
      <p>Other students will no longer be able to accept it. A withdrawn request cannot be reopened, but you can submit a new one before the swap deadline.</p>
    </ConfirmationDialog>
  );
}

// Req 34-39: where the student stands, shown once at the top of the schedule swaps page.
// link: an optional { to, label } shown next to the withdraw button
export function SwapSummary({ data, ownOpen, openCount, link, onWithdraw }) {
  const [withdrawing, setWithdrawing] = useState(false);
  return (
    <section className="panel" aria-labelledby="swap-summary">
      <p className="eyebrow">{data.term.season} {data.term.academicYear}</p>
      <h2 id="swap-summary">Your swap status</h2>
      <dl className="detail-grid">
        <div className="detail-item">
          <dt className="detail-label">Your group</dt>
          <dd className="detail-value">{swapGroupName(data.currentGroup)}</dd>
        </div>
        <div className="detail-item">
          <dt className="detail-label">Swap deadline</dt>
          <dd className="detail-value">
            <time dateTime={data.swapDeadline}>{formatDate(data.swapDeadline)}</time>{' '}
            <span className="muted">{data.swapOpen ? '(open, the deadline day counts)' : '(closed)'}</span>
          </dd>
        </div>
        <div className="detail-item">
          <dt className="detail-label">Your open request</dt>
          <dd className="detail-value">{ownOpen ? <>Offers your group for {swapGroupList(ownOpen.desiredGroups)}</> : 'None'}</dd>
        </div>
        <div className="detail-item">
          <dt className="detail-label">Requests you can accept</dt>
          <dd className="detail-value">{openCount}</dd>
        </div>
      </dl>
      {(ownOpen || link) && (
        <div className="swap-requests-actions">
          {ownOpen && (
            <button type="button" className="button button-secondary" onClick={() => setWithdrawing(true)}>
              <Undo2 size={16} aria-hidden="true" />Withdraw my request
            </button>
          )}
          {link && <Link className="button button-secondary" to={link.to}>{link.label}<ArrowRight size={16} aria-hidden="true" /></Link>}
        </div>
      )}
      {ownOpen && <WithdrawSwapDialog open={withdrawing} onCancel={() => setWithdrawing(false)} onConfirm={() => onWithdraw(ownOpen, () => setWithdrawing(false))} />}
    </section>
  );
}
