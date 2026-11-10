import { Router } from 'express';
import {
  createExitExamRequest,
  decideExitExamRequest,
  getExitExamOptions,
  getExitExamRequest,
  getMyExitExamRequests,
  listExitExamRequests,
} from '../controllers/exit-exam-request-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { validate } from '../middleware/validate.js';
import { createSchema, decisionSchema, idSchema, listQuerySchema, studentIdSchema } from '../validators/exit-exam-request-validators.js';

const router = Router();
const advisor = [authorize('advisor'), requireAdvisingMember];

router.use(protect);

// Req 108: what the Advisor's form shows, and sending the request
router.get('/me', authorize('student'), getMyExitExamRequests);
router.get('/options/:studentId', ...advisor, validate(studentIdSchema, 'params'), getExitExamOptions);
router.post('/', ...advisor, validate(createSchema), createExitExamRequest);

// Req 109: the Coordinator's list, one request, and the decision
router.get('/', authorize('coordinator'), validate(listQuerySchema, 'query'), listExitExamRequests);
router.get('/:id', authorize('coordinator'), validate(idSchema, 'params'), getExitExamRequest);

router.patch('/:id/decision', authorize('coordinator'), validate(idSchema, 'params'), validate(decisionSchema), decideExitExamRequest);

router.use(errorHandler);

export default router;