import { Router } from 'express';
import {
  bookOfficeHour,
  cancelOfficeHourBooking,
  createOfficeHour,
  deleteOfficeHour,
  getMyOfficeHours,
  listOfficeHours,
} from '../controllers/office-hour-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { validate } from '../middleware/validate.js';
import { createSchema, idSchema, listQuerySchema } from '../validators/office-hour-validators.js';

const router = Router();
const advisor = [authorize('advisor'), requireAdvisingMember];

router.use(protect);

// Sprint 3: the advising student's advisor, free slots and own bookings; booking and cancelling
router.get('/me', authorize('student'), getMyOfficeHours);
router.patch('/me/:id/book', authorize('student'), validate(idSchema, 'params'), bookOfficeHour);
router.patch('/me/:id/cancel', authorize('student'), validate(idSchema, 'params'), cancelOfficeHourBooking);

// Sprint 3: the advisor publishes, lists and deletes their own slots
router.get('/', ...advisor, validate(listQuerySchema, 'query'), listOfficeHours);
router.post('/', ...advisor, validate(createSchema), createOfficeHour);
router.delete('/:id', ...advisor, validate(idSchema, 'params'), deleteOfficeHour);

router.use(errorHandler);

export default router;
