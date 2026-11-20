import { Router } from 'express';
import {
  createSlotAssignment, deleteSlotAssignment, getStudentSlotAssignments, updateSlotAssignment,
} from '../controllers/slot-assignment-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { validate } from '../middleware/validate.js';
import { changeSchema, mutationSchema, paramsSchema, querySchema } from '../validators/slot-assignment-validators.js';

const router = Router();
const staff = [authorize('advisor', 'coordinator'), requireAdvisingMember, validate(paramsSchema, 'params')];
const path = '/students/:studentId/courses/:courseId';

router.use(protect);
// Req 75-78: all active advising staff may edit any advising student's Draft.
router.get(path, ...staff, validate(querySchema, 'query'), getStudentSlotAssignments);
router.post(path, ...staff, validate(mutationSchema), createSlotAssignment);
router.patch(path, ...staff, validate(changeSchema), updateSlotAssignment);
router.delete(path, ...staff, validate(mutationSchema), deleteSlotAssignment);
router.use(errorHandler);

export default router;
