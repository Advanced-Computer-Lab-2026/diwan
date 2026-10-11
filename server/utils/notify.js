import Notification from '../models/notification.js';

// Sends an in-app notification to a user (shown on their Notifications page, req 5)
export const notify = (userId, message) => Notification.create({ userId, message });