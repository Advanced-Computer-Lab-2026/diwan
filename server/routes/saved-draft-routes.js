import { Router } from 'express';
import { getStudentDrafts } from '../controllers/saved-draft-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { validate } from '../middleware/validate.js';
import { studentIdSchema } from '../validators/schedule-validators.js';

const router = Router();
router.use(protect);

// Req 74: staff may view saved drafts even after their advising deadline closes.
router.get('/students/:studentId', authorize('advisor', 'coordinator'), requireAdvisingMember,
  validate(studentIdSchema, 'params'), getStudentDrafts);

router.use(errorHandler);
export default router;
