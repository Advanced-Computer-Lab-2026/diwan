import mongoose from 'mongoose';
import Notification from '../models/notification.js';

const notificationDto = (notification) => ({
  id: notification._id,
  message: notification.message,
  isRead: notification.isRead,
  link: notification.link ?? null,
  createdAt: notification.createdAt,
});

// GET /api/notifications (Req 5): my notifications, newest first
export const getMyNotifications = async (req, res) => {
  try {
    const notifications = await Notification.find({ userId: req.user._id }).sort({ createdAt: -1, _id: -1 });
    res.status(200).json({ notifications: notifications.map(notificationDto) });
  } catch {
    res.status(500).json({ message: 'Could not load your notifications' });
  }
};

// GET /api/notifications/unread-count (Req 5): how many of my notifications are unread, for the
// top-bar bell. A count only, so the bell can check often without loading the whole list.
export const getUnreadCount = async (req, res) => {
  try {
    const unreadCount = await Notification.countDocuments({ userId: req.user._id, isRead: false });
    res.status(200).json({ unreadCount });
  } catch {
    res.status(500).json({ message: 'Could not count your notifications' });
  }
};

// PATCH /api/notifications/:id/read (Req 5). Filtering by userId means nobody can mark someone else's
export const markAsRead = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ message: 'Notification not found' });
  }
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { isRead: true },
      { returnDocument: 'after' }
    );
    if (!notification) return res.status(404).json({ message: 'Notification not found' });
    res.status(200).json({ notification: notificationDto(notification) });
  } catch {
    res.status(500).json({ message: 'Could not update the notification' });
  }
};

// PATCH /api/notifications/read-all (Req 5)
export const markAllAsRead = async (req, res) => {
  try {
    const { modifiedCount } = await Notification.updateMany({ userId: req.user._id, isRead: false }, { isRead: true });
    res.status(200).json({ updated: modifiedCount });
  } catch {
    res.status(500).json({ message: 'Could not update your notifications' });
  }
};
