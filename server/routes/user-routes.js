import express from 'express';
import { protect, authorize } from '../middleware/auth-middleware.js';
import { listUsers, updateAccountStatus } from '../controllers/user-account-controller.js';

const router = express.Router();

const adminOnly = [protect, authorize('admin')];

// Req 10: activate or deactivate user accounts
router.get('/', ...adminOnly, listUsers);
router.patch('/:userId/status', ...adminOnly, updateAccountStatus);

export default router;
