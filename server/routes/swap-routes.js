import { Router } from 'express';
import { getEligibleGroups } from '../controllers/swap-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';

const router = Router();

// Req 34: the study groups the logged-in normal student can swap into
router.get('/eligible-groups', protect, authorize('student'), getEligibleGroups);

export default router;