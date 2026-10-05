import { Router } from 'express';
import requireAuth from '../middleware/require-auth.js';
import requireRole from '../middleware/require-role.js';
import validate from '../middleware/validate.js';
import { ROLES } from '../config/constants.js';
import {
  listTermsSchema,
  termIdParamsSchema,
  createTermSchema,
  updateTermSchema,
} from '../validators/term-validators.js';
import { listTerms, getCurrentTerm, getTerm, createTerm, updateTerm } from '../controllers/term-controller.js';

// Owner: slot F (reqs 16, 17)
const router = Router();

const adminOnly = [requireAuth, requireRole(ROLES.ADMIN)];

// Every role needs term dates and deadlines, so reading only requires being logged in.
router.get('/', requireAuth, validate({ query: listTermsSchema }), listTerms);
// Declared before /:termId, otherwise "current" would be treated as a term ID.
router.get('/current', requireAuth, getCurrentTerm);
router.get('/:termId', requireAuth, validate({ params: termIdParamsSchema }), getTerm);

// Reqs 16-17: the Administrator creates terms and updates their dates and deadlines.
router.post('/', ...adminOnly, validate({ body: createTermSchema }), createTerm);
router.patch('/:termId', ...adminOnly, validate({ params: termIdParamsSchema, body: updateTermSchema }), updateTerm);

export default router;
