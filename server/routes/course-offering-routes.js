import express from 'express';
import {
  addSlot,
  createCourseOffering,
  deleteCourseOffering,
  deleteSlot,
  getCourseOfferingById,
  getCourseOfferings,
  getOfferingOptions,
  setPublication,
  updateCourseOffering,
  updateSlot,
} from '../controllers/course-offering-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';

const router = express.Router();

// Every course offering action is for logged-in Administrators only.
router.use(protect, authorize('admin'));

router.route('/').post(createCourseOffering).get(getCourseOfferings);
// Must stay above '/:id' so "options" and "publish" aren't read as offering ids.
router.get('/options', getOfferingOptions);
router.patch('/publish', setPublication);
router.route('/:id').get(getCourseOfferingById).patch(updateCourseOffering).delete(deleteCourseOffering);
router.post('/:id/slots', addSlot);
router.route('/:id/slots/:slotId').patch(updateSlot).delete(deleteSlot);

export default router;
