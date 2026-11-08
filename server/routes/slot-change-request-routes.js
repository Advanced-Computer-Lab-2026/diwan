import { Router } from 'express';
import { createSlotChangeRequest } from '../controllers/slot-change-request-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import { validate } from '../middleware/validate.js';
import { createSchema } from '../validators/slot-change-request-validators.js';

const router = Router();

router.use(protect);

// Req 40: an advising student requests a change to one assigned slot
router.post('/me', authorize('student'), validate(createSchema), createSlotChangeRequest);

router.use(errorHandler);

export default router;
