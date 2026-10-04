import { Router } from 'express';
import requireAuth from '../middleware/require-auth.js';
import validate from '../middleware/validate.js';
import {
  loginLimiter,
  passwordResetRequestLimiter,
  passwordResetVerifyLimiter,
} from '../middleware/rate-limit.js';
import {
  loginSchema,
  passwordResetRequestSchema,
  passwordResetVerifySchema,
  passwordResetConfirmSchema,
} from '../validators/auth-validators.js';
import { login, logout, getCurrentUser } from '../controllers/auth-controller.js';
import {
  requestPasswordReset,
  verifyPasswordResetCode,
  confirmPasswordReset,
} from '../controllers/password-reset-controller.js';

// Owner: slot A (reqs 1-3)
const router = Router();

router.post('/login', loginLimiter, validate({ body: loginSchema }), login);
router.post('/logout', logout);
router.get('/me', requireAuth, getCurrentUser);

router.post('/password-reset/request', passwordResetRequestLimiter, validate({ body: passwordResetRequestSchema }), requestPasswordReset);
router.post('/password-reset/verify', passwordResetVerifyLimiter, validate({ body: passwordResetVerifySchema }), verifyPasswordResetCode);
router.post('/password-reset/confirm', validate({ body: passwordResetConfirmSchema }), confirmPasswordReset);

export default router;
