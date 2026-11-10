import { Router } from 'express';
import { createExitExamRequest, getExitExamOptions } from '../controllers/exit-exam-request-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { validate } from '../middleware/validate.js';
import { createSchema, studentIdSchema } from '../validators/exit-exam-request-validators.js';

const router = Router();
const advisor = [authorize('advisor'), requireAdvisingMember];

router.use(protect);

// Req 108: what the Advisor's form shows, and sending the request
router.get('/options/:studentId', ...advisor, validate(studentIdSchema, 'params'), getExitExamOptions);
router.post('/', ...advisor, validate(createSchema), createExitExamRequest);

router.use(errorHandler);

export default router;