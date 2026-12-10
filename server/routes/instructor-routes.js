import { Router } from 'express';
import {
  createInstructor,
  getInstructor,
  listInstructors,
  updateInstructor,
} from '../controllers/instructor-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import { validate } from '../middleware/validate.js';
import { createSchema, idSchema, listQuerySchema, updateSchema } from '../validators/instructor-validators.js';

const router = Router();
const admin = authorize('admin');

router.use(protect);

// Sprint 3: the Administrator keeps lecturers' and TAs' email and office up to date
router.get('/', admin, validate(listQuerySchema, 'query'), listInstructors);
router.post('/', admin, validate(createSchema), createInstructor);
router.get('/:id', admin, validate(idSchema, 'params'), getInstructor);
router.patch('/:id', admin, validate(idSchema, 'params'), validate(updateSchema), updateInstructor);

router.use(errorHandler);

export default router;
