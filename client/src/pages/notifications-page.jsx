import { useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { PageHeading } from '../components/page-heading.jsx';
import { Badge } from '../components/badge.jsx';
import { notificationService } from '../services/notification-service.js';
import { ResourceState } from '../components/resource-state.jsx';

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadNotifications();
  }, []);

  async function loadNotifications() {
    setLoading(true);
    try {
      const data = await notificationService.fetchNotifications();
      setNotifications(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleMarkRead(id) {
    try {
      await notificationService.markAsRead(id);
      setNotifications(prev =>
        prev.map(n => n._id === id ? { ...n, isRead: true } : n)
      );
    } catch (err) {
      alert('Error marking as read: ' + err.message);
    }
  }

  async function handleMarkAllRead() {
    try {
      await notificationService.markAllRead();
      setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
    } catch (err) {
      alert('Error marking all as read: ' + err.message);
    }
  }

  if (loading) return <ResourceState status="loading" />;
  if (error) return <ResourceState status="error" message={error} />;

  return (
    <div className="notifications-container">
      <PageHeading
        title="Notifications"
        description="Stay updated with your academic progress and scheduling"
        actions={
          notifications.some(n => !n.isRead) && (
            <button
              className="button-primary"
              onClick={handleMarkAllRead}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 16px', borderRadius: 'var(--radius)', background: 'var(--teal)', color: 'white', border: 'none', cursor: 'pointer' }}
            >
              <CheckCheck size={16} /> Mark all as read
            </button>
          )
        }
      />

      <div className="notifications-list" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)', marginTop: 'var(--space-6)' }}>
        {notifications.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 'var(--space-7)', color: 'var(--muted)' }}>
            <Bell size={48} style={{ marginBottom: 'var(--space-4)', opacity: 0.5 }} />
            <p>No notifications yet</p>
          </div>
        ) : (
          notifications.map(n => (
            <div
              key={n._id}
              className="notification-item"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: 'var(--space-4)',
                background: n.isRead ? 'var(--surface)' : 'var(--teal-light)',
                border: `1px solid ${n.isRead ? 'var(--border)' : 'var(--teal)'}`,
                borderRadius: 'var(--radius)',
                transition: 'all 0.2s ease'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)' }}>
                {!n.isRead && <Badge tone="teal">New</Badge>}
                <span style={{ color: 'var(--text)', fontSize: '0.95rem' }}>{n.message}</span>
              </div>
              {!n.isRead && (
                <button
                  onClick={() => handleMarkRead(n._id)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--teal)',
                    cursor: 'pointer',
                    fontSize: '0.8rem',
                    fontWeight: '600',
                    textDecoration: 'underline'
                  }}
                >
                  Mark as read
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
