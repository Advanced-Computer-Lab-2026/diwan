import Notification from '../models/notification.js';
import User from '../models/user.js';
import sendEmail from './send-email.js';

// Every in-app notification is also emailed to the recipient (sprint 1 feedback).
// The email runs after the response path continues: a failed email is logged and never fails the request.
const emailNotification = async (userId, message) => {
  try {
    const user = await User.findById(userId).select('fullName email').lean();
    if (!user?.email) return;
    await sendEmail({
      to: user.email,
      subject: 'New notification from Diwan',
      text: `Hello ${user.fullName},\n\n${message}\n\nYou can see all your notifications on the Notifications page in Diwan.`,
    });
  } catch (error) {
    console.error(`Notification email to user ${userId} failed: ${error.message}`);
  }
};

// Sends an in-app notification to a user (shown on their Notifications page, req 5) and emails it
export const notify = async (userId, message) => {
  const notification = await Notification.create({ userId, message });
  emailNotification(userId, message);
  return notification;
};
