import { Router } from 'express';
import {
  createExtraHoursRequest,
  decideExtraHoursRequest,
  getExtraHoursOptions,
  getExtraHoursRequest,
  getMyExtraHoursRequests,
  listExtraHoursRequests,
  withdrawExtraHoursRequest,
} from '../controllers/extra-hours-request-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { validate } from '../middleware/validate.js';
import { createSchema, decisionSchema, idSchema, listQuerySchema, studentIdSchema } from '../validators/extra-hours-request-validators.js';

const router = Router();
const advisor = [authorize('advisor'), requireAdvisingMember];
const staff = [authorize('advisor', 'coordinator'), requireAdvisingMember];

router.use(protect);

// Req 95: the logged-in advising student's own requests
router.get('/me', authorize('student'), getMyExtraHoursRequests);

// Req 83: what the Advisor can request for a student
router.get('/options/:studentId', ...advisor, validate(studentIdSchema, 'params'), getExtraHoursOptions);
router.post('/', ...advisor, validate(createSchema), createExtraHoursRequest);

// Req 84-86, 95: Coordinators see all; Advisors see their own requests and assigned students
router.get('/', ...staff, validate(listQuerySchema, 'query'), listExtraHoursRequests);
router.get('/:id', ...staff, validate(idSchema, 'params'), getExtraHoursRequest);

// Req 87
router.patch('/:id/decision', authorize('coordinator'), validate(idSchema, 'params'), validate(decisionSchema), decideExtraHoursRequest);

// Req 96
router.patch('/:id/withdraw', ...advisor, validate(idSchema, 'params'), withdrawExtraHoursRequest);

router.use(errorHandler);

export default router;
