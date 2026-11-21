import { Router } from 'express';
import { getAdvisingDetails } from '../controllers/advising-details-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { validate } from '../middleware/validate.js';
import { studentIdSchema } from '../validators/advising-schedule-validators.js';

const router = Router();

router.use(protect);

// Req 59: read-only advising details for active Advisors, Coordinators and Administrators
router.get(
  '/:studentId/details',
  authorize('advisor', 'coordinator', 'admin'),
  requireAdvisingMember,
  validate(studentIdSchema, 'params'),
  getAdvisingDetails,
);

router.use(errorHandler);

export default router;
