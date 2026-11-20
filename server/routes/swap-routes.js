import { Router } from 'express';
import {
  completeSwapRequest,
  createSwapRequest,
  getEligibleGroups,
  getMySwapRequests,
  listOpenSwapRequests,
  withdrawSwapRequest,
} from '../controllers/swap-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import { validate } from '../middleware/validate.js';
import { createSchema, idSchema } from '../validators/swap-validators.js';

const router = Router();

router.use(protect);

// Req 34: the groups (Group 1 · Tutorial 8) the logged-in normal student can swap into
router.get('/eligible-groups', authorize('student'), getEligibleGroups);

// Req 35, 38-39: the logged-in normal student's own swap requests
router.get('/me', authorize('student'), getMySwapRequests);
router.post('/me', authorize('student'), validate(createSchema), createSwapRequest);
router.patch('/me/:id/withdraw', authorize('student'), validate(idSchema, 'params'), withdrawSwapRequest);

// Req 36-37: other students' open requests this student can complete
router.get('/open', authorize('student'), listOpenSwapRequests);
router.patch('/:id/complete', authorize('student'), validate(idSchema, 'params'), completeSwapRequest);

router.use(errorHandler);

export default router;
