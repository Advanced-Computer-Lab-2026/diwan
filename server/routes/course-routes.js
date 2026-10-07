import { Router } from 'express';
import { createCourse, deleteCourse, getCourse, listCourses, updateCourse } from '../controllers/course-controller.js';
import requireAuth, { requireRole } from '../middleware/require-auth.js';

const router = Router();
const adminOnly = [requireAuth, requireRole('admin')];

router.get('/', requireAuth, listCourses);
router.get('/:courseId', requireAuth, getCourse);
router.post('/', ...adminOnly, createCourse);
router.patch('/:courseId', ...adminOnly, updateCourse);
router.delete('/:courseId', ...adminOnly, deleteCourse);

export default router;
