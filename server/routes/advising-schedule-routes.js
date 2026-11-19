import { Router } from 'express';
import {
  createAdvisingSchedule,
  getAdvisingSchedule,
  updateMandatoryCourses,
} from '../controllers/advising-schedule-controller.js';
import { getScheduleLifecycle, markScheduleReady, processSchedule, reopenSchedule } from '../controllers/advising-schedule-lifecycle-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { validate } from '../middleware/validate.js';
import { createSchema, mandatoryCoursesSchema, reopenSchema, studentIdSchema } from '../validators/advising-schedule-validators.js';

const router = Router();
const staff = [authorize('advisor', 'coordinator'), requireAdvisingMember];

router.use(protect);

// Req 62: open a draft schedule
router.post('/', ...staff, validate(createSchema), createAdvisingSchedule);
router.get('/:studentId', ...staff, validate(studentIdSchema, 'params'), getAdvisingSchedule);

// Req 63: choose the mandatory courses
router.patch('/:studentId/mandatory-courses', ...staff, validate(studentIdSchema, 'params'), validate(mandatoryCoursesSchema), updateMandatoryCourses);

// Req 79-82: validate, mark ready for review, process and reopen the schedule
router.get('/:studentId/lifecycle', ...staff, validate(studentIdSchema, 'params'), getScheduleLifecycle);
router.patch('/:studentId/ready', ...staff, validate(studentIdSchema, 'params'), markScheduleReady);
router.patch('/:studentId/process', ...staff, validate(studentIdSchema, 'params'), processSchedule);
router.patch('/:studentId/reopen', ...staff, validate(studentIdSchema, 'params'), validate(reopenSchema), reopenSchedule);

router.use(errorHandler);

export default router;
