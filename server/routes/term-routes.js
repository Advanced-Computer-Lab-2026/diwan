import { Router } from 'express';
import { createTerm, getTerm, listTerms, updateTerm } from '../controllers/term-controller.js';
import requireAuth, { requireRole } from '../middleware/require-auth.js';

const router = Router();
const adminOnly = [requireAuth, requireRole('admin')];

router.get('/', requireAuth, listTerms);
router.get('/:termId', requireAuth, getTerm);
router.post('/', ...adminOnly, createTerm);
router.patch('/:termId', ...adminOnly, updateTerm);

export default router;
