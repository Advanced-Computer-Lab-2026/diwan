import { Router } from 'express';
import {
  createMajorChangeRequest,
  decideMajorChangeRequest,
  getMajorChangeRequest,
  getMyMajorChangeRequests,
  listMajorChangeRequests,
  withdrawMajorChangeRequest,
} from '../controllers/major-change-request-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import { validate } from '../middleware/validate.js';
import { createSchema, decisionSchema, idSchema, listQuerySchema } from '../validators/major-change-request-validators.js';

const router = Router();

router.use(protect);

// Sprint 3: the logged-in student's comparison, own requests, sending and withdrawing
router.get('/me', authorize('student'), getMyMajorChangeRequests);
router.post('/me', authorize('student'), validate(createSchema), createMajorChangeRequest);
router.patch('/me/:id/withdraw', authorize('student'), validate(idSchema, 'params'), withdrawMajorChangeRequest);

// Sprint 3: Coordinators list, open and decide requests
router.get('/', authorize('coordinator'), validate(listQuerySchema, 'query'), listMajorChangeRequests);
router.get('/:id', authorize('coordinator'), validate(idSchema, 'params'), getMajorChangeRequest);
router.patch('/:id/decision', authorize('coordinator'), validate(idSchema, 'params'), validate(decisionSchema), decideMajorChangeRequest);

router.use(errorHandler);

export default router;
