import { Router } from 'express';
import { z } from 'zod';
import requireAuth from '../middleware/require-auth.js';
import requireRole from '../middleware/require-role.js';
import validate from '../middleware/validate.js';
import { ROLES, STAFF_EMAIL_PATTERN } from '../config/constants.js';
import {
  listAdvisors,
  lookupAdvisor,
  addAdvisor,
  removeAdvisor,
} from '../controllers/advisor-controller.js';

// Owner: slot E (reqs 11-15)
const router = Router();

const advisorEmail = z
  .string({ error: 'Enter the advisor\'s GUC email.' })
  .trim()
  .toLowerCase()
  .regex(STAFF_EMAIL_PATTERN, 'Advisor emails must end in @guc.edu.eg.');

const listAdvisorsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const coordinatorOnly = [requireAuth, requireRole(ROLES.COORDINATOR)];

router.get('/', ...coordinatorOnly, validate({ query: listAdvisorsSchema }), listAdvisors);
router.get(
  '/lookup',
  ...coordinatorOnly,
  validate({ query: z.object({ email: advisorEmail }) }),
  lookupAdvisor,
);
router.post('/', ...coordinatorOnly, validate({ body: z.object({ email: advisorEmail }) }), addAdvisor);
router.delete(
  '/:email',
  ...coordinatorOnly,
  validate({ params: z.object({ email: advisorEmail }) }),
  removeAdvisor,
);

export default router;
