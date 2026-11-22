import { useState } from 'react';
import { ArrowRight, CheckCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useResource } from '../hooks/use-resource.js';
import { notificationService } from '../services/notification-service.js';
import '../styles/notifications.css';

const formatDate = (date) => new Date(date).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export default function NotificationsPage() {
  const { data, status, error, retry } = useResource(notificationService.fetchNotifications);
  // Ids marked read during this visit, so the list updates without reloading the page
  const [readIds, setReadIds] = useState(() => new Set());
  const [actionError, setActionError] = useState('');

  const notifications = (data?.notifications ?? []).map((n) => ({ ...n, isRead: n.isRead || readIds.has(n.id) }));
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  async function handleMarkRead(id) {
    try {
      await notificationService.markAsRead(id);
      setActionError('');
      setReadIds((current) => new Set(current).add(id));
    } catch (err) {
      setActionError(err.message);
    }
  }

  // Opening a notification counts as reading it. Navigation does not wait for the request,
  // and if it fails the notification just stays unread.
  function handleOpen(notification) {
    if (notification.isRead) return;
    notificationService.markAsRead(notification.id).catch(() => {});
  }

  async function handleMarkAllRead() {
    try {
      await notificationService.markAllRead();
      setActionError('');
      setReadIds(new Set(notifications.map((n) => n.id)));
    } catch (err) {
      setActionError(err.message);
    }
  }

  return (
    <section className="page-stack" aria-label="Notifications">
      <PageHeading
        eyebrow="Your account"
        title="Notifications"
        description="Updates about your schedule, requests and account."
        backTo="/"
        backLabel="Back to overview"
        actions={unreadCount > 0 && (
          <button type="button" className="button button-primary" onClick={handleMarkAllRead}>
            <CheckCheck size={16} aria-hidden="true" /> Mark all as read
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
              <h2 id="notifications-heading">{unreadCount === 0 ? 'All caught up' : `${unreadCount} unread`}</h2>
            </div>
          </div>
          {actionError && <p className="form-error" role="alert">{actionError}</p>}
          <ul className="notification-list">
            {notifications.map((n) => (
              <li key={n.id} className={`notification-item${n.isRead ? '' : ' is-unread'}`}>
                <div>
                  <p className="detail-label">{formatDate(n.createdAt)} {!n.isRead && <Badge tone="info">New</Badge>}</p>
                  <p className="detail-value">{n.message}</p>
                </div>
                <div className="notification-actions">
                  {!n.isRead && (
                    <button type="button" className="button button-secondary" onClick={() => handleMarkRead(n.id)}>
                      Mark as read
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
