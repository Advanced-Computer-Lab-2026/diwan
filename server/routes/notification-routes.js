import express from 'express';
import { protect } from '../middleware/auth-middleware.js';
import { getMyNotifications, getUnreadCount, markAllAsRead, markAsRead } from '../controllers/notification-controller.js';

const router = express.Router();

// Every role has notifications, so only a login is required
router.use(protect);
router.get('/', getMyNotifications);
router.get('/unread-count', getUnreadCount);
router.patch('/read-all', markAllAsRead);
router.patch('/:id/read', markAsRead);

export default router;
