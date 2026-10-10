import express from 'express';
import { protect, authorize } from '../middleware/auth-middleware.js';
import { getMine, saveMine, getStudent } from '../controllers/scheduling-preference-controller.js';

const router = express.Router();

router.get('/me', protect, authorize('student'), getMine);
router.put('/me', protect, authorize('student'), saveMine);
router.get('/students/:studentId', protect, authorize('coordinator', 'advisor'), getStudent);

export default router;
