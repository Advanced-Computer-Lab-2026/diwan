import { Router } from 'express';
import requireAuth from '../middleware/require-auth.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import requireRole from '../middleware/require-role.js';
import validate from '../middleware/validate.js';
import { ROLES } from '../config/constants.js';
import {
  getMyPreferences,
  getStudentPreferences,
  updateMyPreferences,
} from '../controllers/scheduling-preference-controller.js';
import {
  schedulingPreferenceBodySchema,
  studentIdParamsSchema,
} from '../validators/scheduling-preference-validators.js';

const router = Router();
const studentOnly = [requireAuth, requireRole(ROLES.STUDENT)];
const staffOnly = [requireAuth, requireRole(ROLES.ADVISOR, ROLES.COORDINATOR), requireAdvisingMember];

router.get('/me', ...studentOnly, getMyPreferences);
router.put('/me', ...studentOnly, validate({ body: schedulingPreferenceBodySchema }), updateMyPreferences);
router.get(
  '/students/:studentId',
  ...staffOnly,
  validate({ params: studentIdParamsSchema }),
  getStudentPreferences,
);

export default router;
