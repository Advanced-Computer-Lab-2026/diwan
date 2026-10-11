import express from 'express';
import { protect, authorize } from '../middleware/auth-middleware.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { listStudents, getStudent } from '../controllers/student-controller.js';

const router = express.Router();

router.use(protect, authorize('admin', 'coordinator', 'advisor'), requireAdvisingMember);
router.get('/', listStudents);
router.get('/:studentId', getStudent);

export default router;
