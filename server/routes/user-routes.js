import { Router } from 'express';
import requireAuth from '../middleware/require-auth.js';
import requireRole from '../middleware/require-role.js';
import validate from '../middleware/validate.js';
import { ROLES } from '../config/constants.js';
import { listUsersSchema, userIdParamsSchema, accountStatusBodySchema } from '../validators/user-validators.js';
import { listUsers, updateAccountStatus } from '../controllers/user-account-controller.js';

// Owner: slot B (req 4) and slot E (req 10)
const router = Router();

const adminOnly = [requireAuth, requireRole(ROLES.ADMIN)];

// Req 10: activate or deactivate user accounts.
router.get('/', ...adminOnly, validate({ query: listUsersSchema }), listUsers);
router.patch(
  '/:userId/status',
  ...adminOnly,
  validate({ params: userIdParamsSchema, body: accountStatusBodySchema }),
  updateAccountStatus,
);

export default router;
