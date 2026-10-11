import express from 'express';
import { protect, authorize } from '../middleware/auth-middleware.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { getAcademicHistory } from '../controllers/academic-history-controller.js';

const router = express.Router();

router.get('/:studentId', protect, authorize('student', 'advisor', 'coordinator'), requireAdvisingMember, getAcademicHistory);

export default router;
