import { Router } from 'express';
import {
  exportScheduleActivities,
  getStudentScheduleActivities,
  listScheduleActivities,
} from '../controllers/schedule-activity-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import { validate } from '../middleware/validate.js';
import {
  exportQuerySchema,
  listQuerySchema,
  studentIdSchema,
} from '../validators/schedule-activity-validators.js';

const router = Router();
const staff = authorize('coordinator', 'admin');

router.use(protect);

// Req 123-125: Coordinator and Administrator activity history
router.get('/', staff, validate(listQuerySchema, 'query'), listScheduleActivities);
router.get('/export', staff, validate(exportQuerySchema, 'query'), exportScheduleActivities);
router.get('/students/:studentId', staff, validate(studentIdSchema, 'params'), getStudentScheduleActivities);

router.use(errorHandler);

export default router;
