import { Router } from 'express';
import {
  createGraduationPlan,
  deleteGraduationPlan,
  getGraduationPlanOptions,
  submitGraduationPlan,
  updateGraduationPlan,
} from '../controllers/graduation-plan-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { validate } from '../middleware/validate.js';
import { createSchema, idSchema, studentIdSchema, updateSchema } from '../validators/graduation-plan-validators.js';

const router = Router();
const advisor = [authorize('advisor'), requireAdvisingMember];

router.use(protect);

// Req 103-107: the Advisor plans, saves as a private draft, updates, deletes and submits
router.get('/options/:studentId', ...advisor, validate(studentIdSchema, 'params'), getGraduationPlanOptions);
router.post('/', ...advisor, validate(createSchema), createGraduationPlan);
router.patch('/:id', ...advisor, validate(idSchema, 'params'), validate(updateSchema), updateGraduationPlan);
router.delete('/:id', ...advisor, validate(idSchema, 'params'), deleteGraduationPlan);
router.patch('/:id/submit', ...advisor, validate(idSchema, 'params'), submitGraduationPlan);

router.use(errorHandler);

export default router;
