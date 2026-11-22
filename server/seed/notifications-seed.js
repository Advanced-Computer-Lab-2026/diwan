import Notification from '../models/notification.js';
import User from '../models/user.js';
import { MESSAGES } from '../utils/notification-messages.js';
import { notifications } from './data/notifications.js';

const DAY_MS = 86400000;

// Reqs 5, 117-121: sample notifications with the app's real wording and links. A reminder's
// `deadlineInDays` becomes a deadline that many days from now. Returns a one-line summary for the seed log.
export const seedNotifications = async (now = new Date()) => {
  const docs = [];
  for (const { userEmail, event, input, message, link = null, isRead, daysAgo } of notifications) {
    const user = await User.findOne({ email: userEmail }).select('_id').lean();
    if (!user) throw new Error(`Notification: no user with email ${userEmail}`);
    if (event && !MESSAGES[event]) throw new Error(`Notification: unknown event ${event}`);
    const { deadlineInDays, ...rest } = input ?? {};
    const values = deadlineInDays === undefined ? rest : { ...rest, deadline: new Date(now.getTime() + deadlineInDays * DAY_MS) };
    const createdAt = new Date(now.getTime() - daysAgo * DAY_MS);
    docs.push({ userId: user._id, message: event ? MESSAGES[event](values).message : message, link, isRead, createdAt, updatedAt: createdAt });
  }
  // timestamps: false keeps the sample dates instead of stamping everything with "now"
  await Notification.insertMany(docs, { timestamps: false });
  const events = new Set(notifications.map(({ event }) => event).filter(Boolean));
  return `Seeded ${docs.length} notifications covering ${events.size} of ${Object.keys(MESSAGES).length} notification events`;
};
