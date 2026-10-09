import { request } from './api.js';

export const notificationService = {
  async fetchNotifications(_user, options) {
    return request('/notifications', options);
  },

  async markAsRead(id) {
    return request(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
  },

  async markAllRead() {
    return request('/notifications/read-all', { method: 'PATCH' });
  },
};
