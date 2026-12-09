import { request } from './api.js';

// Fired after notifications are marked read, so the top-bar bell re-checks its unread dot
export const NOTIFICATIONS_CHANGED_EVENT = 'diwan:notifications-changed';
export const announceNotificationsChanged = () => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));

export const notificationService = {
  async fetchNotifications(_user, options) {
    return request('/notifications', options);
  },

  async fetchUnreadCount(_user, options) {
    return request('/notifications/unread-count', options);
  },

  async markAsRead(id) {
    return request(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
  },

  async markAllRead() {
    return request('/notifications/read-all', { method: 'PATCH' });
  },
};
