import { Router } from 'express';
import { listSemesterGpas, recordSemesterGpa } from '../controllers/semester-gpa-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import { validate } from '../middleware/validate.js';
import { semesterGpaSchema, studentIdSchema } from '../validators/semester-gpa-validators.js';

const router = Router();

router.use(protect, authorize('admin'));

// Req 118: Administrators record each semester's cumulative GPA
router.get('/students/:studentId', validate(studentIdSchema, 'params'), listSemesterGpas);
router.put('/students/:studentId', validate(studentIdSchema, 'params'), validate(semesterGpaSchema), recordSemesterGpa);

router.use(errorHandler);

export default router;
