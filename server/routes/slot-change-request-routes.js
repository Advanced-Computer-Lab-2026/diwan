import { Router } from 'express';
import {
  createSlotChangeRequest,
  decideSlotChangeRequest,
  getMySlotChangeRequests,
  getSlotChangeRequest,
  listSlotChangeRequests,
  withdrawSlotChangeRequest,
} from '../controllers/slot-change-request-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { validate } from '../middleware/validate.js';
import {
  createSchema,
  decisionSchema,
  idSchema,
  listQuerySchema,
} from '../validators/slot-change-request-validators.js';

const router = Router();
const staff = [authorize('advisor', 'coordinator'), requireAdvisingMember];

router.use(protect);

// Req 40: an advising student requests a change to one assigned slot
router.post('/me', authorize('student'), validate(createSchema), createSlotChangeRequest);

// Reqs 41-42: an advising student views and withdraws their own requests
router.get('/me', authorize('student'), getMySlotChangeRequests);
router.patch('/me/:id/withdraw', authorize('student'), validate(idSchema, 'params'), withdrawSlotChangeRequest);

// Reqs 43-48: advisor-scoped and coordinator-wide request review
router.get('/', ...staff, validate(listQuerySchema, 'query'), listSlotChangeRequests);
router.get('/:id', ...staff, validate(idSchema, 'params'), getSlotChangeRequest);
router.patch(
  '/:id/decision',
  ...staff,
  validate(idSchema, 'params'),
  validate(decisionSchema),
  decideSlotChangeRequest,
);

router.use(errorHandler);

export default router;
