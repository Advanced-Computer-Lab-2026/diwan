import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCheck } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useResource } from '../hooks/use-resource.js';
import { announceNotificationsChanged, notificationService } from '../services/notification-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/notifications.css';

export default function NotificationsPage() {
  const { data, status, error, retry } = useResource(notificationService.fetchNotifications);
  // Ids marked read during this visit, so the list updates without reloading the page
  const [readIds, setReadIds] = useState(() => new Set());
  const [params, setParams] = useSearchParams();
  const unreadOnly = params.get('view') === 'unread';
  const [pending, setPending] = useState(null);
  const list = useRef(null);
  const heading = useRef(null);
  const focusAfterRead = useRef(null);
  const [actionError, setActionError] = useState('');

  const notifications = (data?.notifications ?? []).map((n) => ({ ...n, isRead: n.isRead || readIds.has(n.id) }));
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const visible = unreadOnly ? notifications.filter((item) => !item.isRead) : notifications;

  function changeView(unread) {
    const next = new URLSearchParams(params);
    if (unread) next.set('view', 'unread');
    else next.delete('view');
    setParams(next, { replace: true });
  }

  useLayoutEffect(() => {
    const restore = focusAfterRead.current;
    focusAfterRead.current = null;
    if (!restore || (document.activeElement !== document.body && document.activeElement !== restore.trigger)) return;
    const unreadButtons = [...(list.current?.querySelectorAll('[data-mark-read]') ?? [])];
    const target = unreadButtons[Math.min(restore.index, unreadButtons.length - 1)];
    (target ?? heading.current)?.focus();
  }, [readIds]);

  async function markRead(event, id) {
    if (pending) return;
    const trigger = event.currentTarget;
    const index = [...(list.current?.querySelectorAll('[data-mark-read]') ?? [])].indexOf(trigger);
    const focused = trigger === document.activeElement;
    setPending(id ?? 'all');
    try {
      if (id) await notificationService.markAsRead(id);
      else await notificationService.markAllRead();
      if (focused) focusAfterRead.current = { trigger, index };
      setActionError('');
      setReadIds((current) => new Set([...current, ...(id ? [id] : notifications.map((item) => item.id))]));
      announceNotificationsChanged();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setPending(null);
    }
  }

  // Opening a notification counts as reading it. Navigation does not wait for the request,
  // and if it fails the notification just stays unread.
  function handleOpen(notification) {
    if (notification.isRead) return;
    notificationService.markAsRead(notification.id).then(announceNotificationsChanged, () => {});
  }

  return (
    <section className="page-stack" aria-label="Notifications">
      <PageHeading
        eyebrow="Workspace"
        title="Notifications"
        description="Updates about your schedule, requests and account."
        backTo="/"
        backLabel="Back to overview"
        actions={unreadCount > 0 && (
          <button type="button" className="button button-primary" disabled={Boolean(pending) && pending !== 'all'} aria-disabled={Boolean(pending)} onClick={(event) => markRead(event)}>
            <CheckCheck size={16} aria-hidden="true" /> {pending === 'all' ? 'Marking all as read...' : 'Mark all as read'}
          </button>
        )}
      />
      <ResourceState
        status={status}
        error={error}
        onRetry={retry}
        empty={status === 'success' && notifications.length === 0}
        emptyTitle="No notifications yet"
        emptyDescription="New updates will appear here."
      >
        <section className="panel" aria-labelledby="notifications-heading">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Inbox</p>
              <h2 id="notifications-heading" ref={heading} tabIndex={-1} aria-live="polite">{unreadCount === 0 ? 'All caught up' : `${unreadCount} unread`}</h2>
            </div>
          </div>
          <div className="notification-views" role="group" aria-label="Notification view">
            <button type="button" className="button button-secondary" aria-pressed={!unreadOnly} onClick={() => changeView(false)}>All</button>
            <button type="button" className="button button-secondary" aria-pressed={unreadOnly} onClick={() => changeView(true)}>Unread ({unreadCount})</button>
          </div>
          {unreadOnly && !unreadCount && <p className="muted">No unread notifications. Choose All to see earlier updates.</p>}
          {actionError && <p className="form-error" role="alert">{actionError}</p>}
          <ul className="notification-list" ref={list}>
            {visible.map((n) => (
              <li key={n.id} className={`notification-item${n.isRead ? '' : ' is-unread'}`}>
                <div>
                  <p className="detail-label"><time dateTime={n.createdAt}>{formatDateTime(n.createdAt)}</time> {!n.isRead && <Badge tone="info">New</Badge>}</p>
                  <p className="detail-value">{n.message}</p>
                </div>
                <div className="notification-actions">
                  {!n.isRead && (
                    <button type="button" className="button button-secondary" data-mark-read disabled={Boolean(pending) && pending !== n.id} aria-disabled={Boolean(pending)} onClick={(event) => markRead(event, n.id)}>
                      {pending === n.id ? 'Marking as read...' : 'Mark as read'}
                    </button>
                  )}
                  {n.link && (
                    <Link className="button button-quiet" to={n.link} aria-label={`Open: ${n.message}`} onClick={() => handleOpen(n)}>
                      Open<ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      </ResourceState>
    </section>
  );
}
