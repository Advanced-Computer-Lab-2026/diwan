import express from 'express';
import { forgotPassword, getMe, login, logout, resetPassword } from '../controllers/auth-controller.js';
import { protect } from '../middleware/auth-middleware.js';

const router = express.Router();

router.get('/me', protect, getMe);

router.post('/login', login);
router.post('/logout', logout);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);

export default router;
