import express from 'express';
import { protect, authorize } from '../middleware/auth-middleware.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { validate } from '../middleware/validate.js';
import { studentIdSchema } from '../validators/schedule-validators.js';
import { bachelorSelectionSchema } from '../validators/bachelor-project-validators.js';
import { getBachelorProject, saveBachelorProject } from '../controllers/bachelor-project-controller.js';

const router = express.Router();
router.use(protect, authorize('advisor', 'coordinator'), requireAdvisingMember);
router.get('/students/:studentId', validate(studentIdSchema, 'params'), getBachelorProject);
router.put('/students/:studentId', validate(studentIdSchema, 'params'), validate(bachelorSelectionSchema), saveBachelorProject);

export default router;
