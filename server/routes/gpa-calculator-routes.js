import { Router } from 'express';
import { getMyGpaCalculator, previewMyGpa } from '../controllers/gpa-calculator-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import { validate } from '../middleware/validate.js';
import { previewSchema } from '../validators/gpa-calculator-validators.js';

const router = Router();

router.use(protect);

// Sprint 3 GPA calculator: normal and advising students project their own GPA. Nothing is saved
router.get('/me', authorize('student'), getMyGpaCalculator);
router.post('/me/preview', authorize('student'), validate(previewSchema), previewMyGpa);

router.use(errorHandler);

export default router;
