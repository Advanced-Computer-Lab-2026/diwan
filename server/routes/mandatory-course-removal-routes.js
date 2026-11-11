import { Router } from 'express';
import {
  createMandatoryCourseRemoval,
  decideMandatoryCourseRemoval,
  getMandatoryCourseRemoval,
  listMandatoryCourseRemovals,
} from '../controllers/mandatory-course-removal-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { validate } from '../middleware/validate.js';
import { createSchema, decisionSchema, idSchema, listQuerySchema } from '../validators/mandatory-course-removal-validators.js';

const router = Router();

router.use(protect);

// Req 64: an Advisor requests a removal
router.post('/', authorize('advisor'), requireAdvisingMember, validate(createSchema), createMandatoryCourseRemoval);

// Req 65-69: the Coordinator reviews and decides
router.get('/', authorize('coordinator'), validate(listQuerySchema, 'query'), listMandatoryCourseRemovals);
router.get('/:id', authorize('coordinator'), validate(idSchema, 'params'), getMandatoryCourseRemoval);
router.patch('/:id/decision', authorize('coordinator'), validate(idSchema, 'params'), validate(decisionSchema), decideMandatoryCourseRemoval);

router.use(errorHandler);

export default router;
