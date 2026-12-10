import { Router } from 'express';
import {
  createAdvisingFeedback,
  getAdvisorFeedback,
  getMyAdvisingFeedback,
  getReceivedAdvisingFeedback,
  listAdvisingFeedback,
  updateAdvisingFeedback,
} from '../controllers/advising-feedback-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { validate } from '../middleware/validate.js';
import { advisorIdSchema, createSchema, idSchema, listQuerySchema, updateSchema } from '../validators/advising-feedback-validators.js';

const router = Router();

router.use(protect);

// Sprint 3: the advising student rates the advising behind each processed schedule
router.get('/me', authorize('student'), getMyAdvisingFeedback);
router.post('/me', authorize('student'), validate(createSchema), createAdvisingFeedback);
router.patch('/me/:id', authorize('student'), validate(idSchema, 'params'), validate(updateSchema), updateAdvisingFeedback);

// Sprint 3: an advisor's own anonymous feedback, once enough students rated them
router.get('/received', authorize('advisor'), requireAdvisingMember, getReceivedAdvisingFeedback);

// Sprint 3: the Coordinator sees every advisor's average and anonymous comments
router.get('/', authorize('coordinator'), validate(listQuerySchema, 'query'), listAdvisingFeedback);
router.get('/advisors/:advisorId', authorize('coordinator'), validate(advisorIdSchema, 'params'), validate(listQuerySchema, 'query'), getAdvisorFeedback);

router.use(errorHandler);

export default router;
