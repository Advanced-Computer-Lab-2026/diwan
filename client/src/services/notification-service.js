export const notificationService = {
  async fetchNotifications() {
    const response = await fetch('/api/notifications');
    if (!response.ok) throw new Error('Failed to fetch notifications');
    return response.json();
  },

  async markAsRead(id) {
    const response = await fetch(`/api/notifications/${id}/read`, {
      method: 'PATCH',
    });
    if (!response.ok) throw new Error('Failed to mark notification as read');
    return response.json();
  },

  async markAllRead() {
    const response = await fetch('/api/notifications/read-all', {
      method: 'PATCH',
    });
    if (!response.ok) throw new Error('Failed to mark all as read');
    return response.json();
  },
};
