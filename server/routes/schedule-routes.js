import { Router } from 'express';
import { getMySchedule, getStudentSchedule } from '../controllers/schedule-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import { validate } from '../middleware/validate.js';
import { scheduleQuerySchema, studentIdSchema } from '../validators/schedule-validators.js';

const router = Router();

// Every schedule view needs a logged-in user (req 1 login). Only GET routes, so Administrators stay read-only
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

export default router;
