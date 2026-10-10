import express from 'express';
import { protect, authorize } from '../middleware/auth-middleware.js';
import { createCourse, deleteCourse, getCourse, importCourses, listCourses, updateCourse } from '../controllers/course-controller.js';
import errorHandler from '../middleware/error-handler.js';

const router = express.Router();

router.get('/', protect, listCourses);
// Declared before /:courseId so "import" is never treated as a course id.
router.post('/import', protect, authorize('admin'), express.text({ type: 'text/csv', limit: '1mb' }), importCourses);
router.get('/:courseId', protect, getCourse);
router.post('/', protect, authorize('admin'), createCourse);
router.patch('/:courseId', protect, authorize('admin'), updateCourse);
router.delete('/:courseId', protect, authorize('admin'), deleteCourse);
router.use(errorHandler);

export default router;
