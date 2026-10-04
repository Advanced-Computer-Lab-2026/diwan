import { Router } from 'express';
import requireAuth from '../middleware/require-auth.js';
import validate from '../middleware/validate.js';
import { loginSchema } from '../validators/auth-validators.js';
import { login, logout, getCurrentUser } from '../controllers/auth-controller.js';

// Owner: slot A (reqs 1-3)
const router = Router();

router.post('/login', validate({ body: loginSchema }), login);
router.post('/logout', logout);
router.get('/me', requireAuth, getCurrentUser);

export default router;
