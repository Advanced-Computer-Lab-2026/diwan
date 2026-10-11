import express from 'express';
import { protect, authorize } from '../middleware/auth-middleware.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { getMandatoryCourses } from '../controllers/mandatory-course-controller.js';

const router = express.Router();

router.get('/students/:studentId', protect, authorize('coordinator', 'advisor'), requireAdvisingMember, getMandatoryCourses);

export default router;
