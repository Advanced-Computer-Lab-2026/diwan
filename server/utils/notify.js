import Notification from '../models/notification.js';

// Sends an in-app notification to a user (shown on their Notifications page, req 5).
// `link` is the in-app page it is about, e.g. '/slot-change-requests/<id>'
export const notify = (userId, message, { link = null } = {}) => Notification.create({ userId, message, link });
