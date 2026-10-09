import express from 'express';
import { getStudent, listStudents } from '../controllers/student-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';

const router = express.Router();

router.use(protect, authorize('coordinator', 'admin'));
router.get('/', listStudents);
router.get('/:studentId', getStudent);

export default router;
