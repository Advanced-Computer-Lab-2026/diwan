import { Router } from 'express';
import requireAuth from '../middleware/require-auth.js';
import requireRole from '../middleware/require-role.js';
import validate from '../middleware/validate.js';
import { ROLES } from '../config/constants.js';
import {
  listCoursesSchema,
  courseIdParamsSchema,
  createCourseSchema,
  updateCourseSchema,
} from '../validators/course-validators.js';
import {
  listCourses,
  getCourse,
  createCourse,
  updateCourse,
  deleteCourse,
} from '../controllers/course-controller.js';

// Owner: slot F (reqs 18-21, 128)
const router = Router();

const adminOnly = [requireAuth, requireRole(ROLES.ADMIN)];

// Advisors, coordinators and students all browse the catalogue, so reading only requires being logged in.
router.get('/', requireAuth, validate({ query: listCoursesSchema }), listCourses);
router.get('/:courseId', requireAuth, validate({ params: courseIdParamsSchema }), getCourse);

// Reqs 18, 20, 21: only the Administrator changes the catalogue.
router.post('/', ...adminOnly, validate({ body: createCourseSchema }), createCourse);
router.patch(
  '/:courseId',
  ...adminOnly,
  validate({ params: courseIdParamsSchema, body: updateCourseSchema }),
  updateCourse,
);
router.delete('/:courseId', ...adminOnly, validate({ params: courseIdParamsSchema }), deleteCourse);

export default router;
