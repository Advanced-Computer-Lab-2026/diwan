import { Router } from 'express';
import { getMySchedule, getStudentSchedule } from '../controllers/schedule-controller.js';
import { addStudentDraftCourse } from '../controllers/draft-course-controller.js';
import { removeStudentDraftCourse } from '../controllers/draft-course-removal-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import { validate } from '../middleware/validate.js';
import { draftCourseMutationSchema, scheduleQuerySchema, studentIdSchema } from '../validators/schedule-validators.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';

const router = Router();

// Every schedule endpoint requires login; administrators have read-only access.
router.use(protect);

// Reqs 31-33: a student's own schedule
router.get('/me', authorize('student'), validate(scheduleQuerySchema, 'query'), getMySchedule);

// Req 31: Advisors, Coordinators and Administrators open a student's schedule.
// The params check runs first, so req.validated ends up holding the query (termId)
router.get(
  '/students/:studentId',
  authorize('advisor', 'coordinator', 'admin'),
  validate(studentIdSchema, 'params'),
  validate(scheduleQuerySchema, 'query'),
  getStudentSchedule
);

router.post('/students/:studentId/courses', authorize('advisor', 'coordinator'), requireAdvisingMember,
  validate(studentIdSchema, 'params'), validate(draftCourseMutationSchema), addStudentDraftCourse);

router.delete('/students/:studentId/courses', authorize('advisor', 'coordinator'), requireAdvisingMember,
  validate(studentIdSchema, 'params'), validate(draftCourseMutationSchema), removeStudentDraftCourse);

export default router;
