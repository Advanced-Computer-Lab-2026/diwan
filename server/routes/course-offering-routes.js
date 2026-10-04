import express from 'express';
import {
  addSlot,
  createCourseOffering,
  deleteCourseOffering,
  deleteSlot,
  getCourseOfferingById,
  getCourseOfferings,
  setPublication,
  updateCourseOffering,
  updateSlot,
} from '../controllers/course-offering-controller.js';

const router = express.Router();

// TODO: protect every route with the auth and Administrator-only middleware from the
// auth feature once it is merged into staging.
router.route('/').post(createCourseOffering).get(getCourseOfferings);
// Must stay above '/:id' so "publish" isn't read as an offering id.
router.patch('/publish', setPublication);
router.route('/:id').get(getCourseOfferingById).patch(updateCourseOffering).delete(deleteCourseOffering);
router.post('/:id/slots', addSlot);
router.route('/:id/slots/:slotId').patch(updateSlot).delete(deleteSlot);

export default router;
