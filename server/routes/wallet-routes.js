import express from 'express';
import { protect, authorize } from '../middleware/auth-middleware.js';
import { getMyWallet } from '../controllers/wallet-controller.js';

const router = express.Router();

router.use(protect, authorize('student'));
router.get('/', getMyWallet);

export default router;
