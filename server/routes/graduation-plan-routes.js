import { Router } from 'express';
import {
  createGraduationPlan,
  decideGraduationPlan,
  deleteGraduationPlan,
  getGraduationPlan,
  getGraduationPlanOptions,
  getMyGraduationPlan,
  listGraduationPlans,
  submitGraduationPlan,
  updateGraduationPlan,
} from '../controllers/graduation-plan-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { validate } from '../middleware/validate.js';
import {
  createSchema, decisionSchema, idSchema, listQuerySchema, studentIdSchema, updateSchema,
} from '../validators/graduation-plan-validators.js';

const router = Router();
const advisor = [authorize('advisor'), requireAdvisingMember];
const staff = [authorize('advisor', 'coordinator'), requireAdvisingMember];

router.use(protect);

// Req 114: the logged-in advising student's accepted plan
router.get('/me', authorize('student'), getMyGraduationPlan);

// Req 103-107: the Advisor plans, saves as a private draft, updates, deletes and submits
router.get('/options/:studentId', ...advisor, validate(studentIdSchema, 'params'), getGraduationPlanOptions);
router.post('/', ...advisor, validate(createSchema), createGraduationPlan);
router.patch('/:id', ...advisor, validate(idSchema, 'params'), validate(updateSchema), updateGraduationPlan);
router.delete('/:id', ...advisor, validate(idSchema, 'params'), deleteGraduationPlan);
router.patch('/:id/submit', ...advisor, validate(idSchema, 'params'), submitGraduationPlan);

// Req 110-113: submitted plans, their filters and search, and the Coordinator's decision
router.get('/', ...staff, validate(listQuerySchema, 'query'), listGraduationPlans);
router.get('/:id', ...staff, validate(idSchema, 'params'), getGraduationPlan);
router.patch('/:id/decision', authorize('coordinator'), validate(idSchema, 'params'), validate(decisionSchema), decideGraduationPlan);

router.use(errorHandler);

export default router;
