import express from 'express';
import {
  createCourseOffering,
  getCourseOfferingById,
  getCourseOfferings,
} from '../controllers/course-offering-controller.js';

const router = express.Router();

// TODO: protect every route with the auth and Administrator-only middleware from the
// auth feature once it is merged into staging.
router.route('/').post(createCourseOffering).get(getCourseOfferings);
router.get('/:id', getCourseOfferingById);

export default router;