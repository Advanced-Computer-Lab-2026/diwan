import Notification from '../models/notification.js';
import { emailNotification } from './notification-emails.js';

// Sends an in-app notification to a user (shown on their Notifications page, req 5).
// `link` is the in-app page it is about, e.g. '/slot-change-requests/<id>'.
// Pass { email: '<subject>' } only for an important notification (see utils/notification-emails.js):
// it is then also emailed, after the response path continues, so a slow or failed email never blocks the request.
export const notify = async (userId, message, { email = null, link = null } = {}) => {
  const notification = await Notification.create({ userId, message, link });
  if (email) emailNotification(userId, email, message, link);
  return notification;
};
