import { Router } from 'express';
import {
  cancelPayment,
  confirmPayment,
  createPayment,
  getMyPayment,
  getMyPayments,
  getSimulatedGatewaySession,
  updateSimulatedGatewaySession,
} from '../controllers/payment-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import { validate } from '../middleware/validate.js';
import { createSchema, idSchema, sessionIdSchema, simulatedGatewaySchema } from '../validators/payment-validators.js';

const router = Router();

router.use(protect, authorize('student'));

// Req 90-94, 97: the logged-in advising student's own payments and deferred charges
router.get('/me', getMyPayments);
router.post('/me', validate(createSchema), createPayment);
router.get('/me/:id', validate(idSchema, 'params'), getMyPayment);
router.patch('/me/:id/confirm', validate(idSchema, 'params'), confirmPayment);
router.patch('/me/:id/cancel', validate(idSchema, 'params'), cancelPayment);

// Req 91: the simulated sandbox gateway (when STRIPE_SECRET_KEY is not set)
router.get('/simulated-gateway/:sessionId', validate(sessionIdSchema, 'params'), getSimulatedGatewaySession);
router.patch('/simulated-gateway/:sessionId', validate(sessionIdSchema, 'params'), validate(simulatedGatewaySchema), updateSimulatedGatewaySession);

router.use(errorHandler);

export default router;
