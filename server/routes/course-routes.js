import express, { Router } from 'express';
import { createCourse, deleteCourse, getCourse, importCourses, listCourses, updateCourse } from '../controllers/course-controller.js';
import requireAuth, { requireRole } from '../middleware/require-auth.js';

const router = Router();
const adminOnly = [requireAuth, requireRole('admin')];

router.get('/', requireAuth, listCourses);
// Declared before /:courseId so "import" is never treated as a course id.
router.post('/import', ...adminOnly, express.text({ type: 'text/csv', limit: '1mb' }), importCourses);
router.get('/:courseId', requireAuth, getCourse);
router.post('/', ...adminOnly, createCourse);
router.patch('/:courseId', ...adminOnly, updateCourse);
router.delete('/:courseId', ...adminOnly, deleteCourse);

export default router;
