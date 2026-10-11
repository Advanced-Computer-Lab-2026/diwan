import express from 'express';
import { protect, authorize } from '../middleware/auth-middleware.js';
import { createTerm, getTerm, listTerms, updateTerm } from '../controllers/term-controller.js';
import errorHandler from '../middleware/error-handler.js';

const router = express.Router();

router.get('/', protect, listTerms);
router.get('/:termId', protect, getTerm);
router.post('/', protect, authorize('admin'), createTerm);
router.patch('/:termId', protect, authorize('admin'), updateTerm);
router.use(errorHandler);

export default router;
