import { Router } from 'express';
import { getWorkflowDashboard } from '../controllers/workflow-dashboard-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import { validate } from '../middleware/validate.js';
import { listQuerySchema } from '../validators/workflow-dashboard-validators.js';

const router = Router();

router.use(protect);

// Req 122: the Coordinator sees the system-derived pending-work dashboard
router.get('/', authorize('coordinator'), validate(listQuerySchema, 'query'), getWorkflowDashboard);

router.use(errorHandler);

export default router;
