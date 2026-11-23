import { Router } from 'express';
import { prepareLecturePairing } from '../controllers/lecture-pairing-controller.js';
import { getCourseOfferingById, getCourseOfferings, getOfferingOptions, updateSlot } from '../controllers/course-offering-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import { validate } from '../middleware/validate.js';
import { pairingSchema, slotParamsSchema } from '../validators/lecture-pairing-validators.js';

const router = Router();
const staff = authorize('admin', 'coordinator');

router.use(protect);

// Sprint 1 feedback: Coordinators read offerings and pair each tutorial or lab with a lecture group.
// Times, rooms and capacity stay Administrator-only on /api/course-offerings.
router.get('/options', staff, getOfferingOptions);
router.get('/', staff, getCourseOfferings);
router.get('/:id', staff, getCourseOfferingById);
// The shared slot update keeps the term lock, publication checks and rollback
router.patch('/:id/slots/:slotId', staff, validate(slotParamsSchema, 'params'), validate(pairingSchema), prepareLecturePairing, updateSlot);

router.use(errorHandler);

export default router;
