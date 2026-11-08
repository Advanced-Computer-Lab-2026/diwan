import express from 'express';
import { protect, authorize } from '../middleware/auth-middleware.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { validate } from '../middleware/validate.js';
import { studentIdSchema } from '../validators/schedule-validators.js';
import { eligibleCourseQuerySchema } from '../validators/eligible-course-validators.js';
import { getStudentEligibleCourses } from '../controllers/eligible-course-controller.js';

const router = express.Router();
router.get('/students/:studentId', protect, authorize('advisor', 'coordinator'), requireAdvisingMember,
  validate(studentIdSchema, 'params'), validate(eligibleCourseQuerySchema, 'query'), getStudentEligibleCourses);

export default router;
