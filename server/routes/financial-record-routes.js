import { Router } from 'express';
import {
  createReversalRequest,
  exportFinancialRecords,
  getFinancialRecord,
  listFinancialRecords,
  listRequestFinancialRecords,
  reverseFinancialRecord,
} from '../controllers/financial-record-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { validate } from '../middleware/validate.js';
import {
  exportQuerySchema,
  idSchema,
  listQuerySchema,
  requestIdSchema,
  reversalRequestSchema,
  reversalSchema,
} from '../validators/financial-record-validators.js';

const router = Router();
const finance = authorize('coordinator', 'admin');

router.use(protect);

// Req 102: the Advisor asks for a paid or deferred charge to be reversed
router.post('/reversal-requests', authorize('advisor'), requireAdvisingMember, validate(reversalRequestSchema), createReversalRequest);

// Req 95, 102: the records of one request, shown on the extra-hours request page
router.get('/requests/:requestId', authorize('advisor', 'coordinator', 'admin'), requireAdvisingMember, validate(requestIdSchema, 'params'), listRequestFinancialRecords);

// Req 98-101, 127: Coordinators and Administrators
router.get('/', finance, validate(listQuerySchema, 'query'), listFinancialRecords);
router.get('/export', finance, validate(exportQuerySchema, 'query'), exportFinancialRecords);
router.get('/:id', finance, validate(idSchema, 'params'), getFinancialRecord);

// Req 102
router.patch('/:id/reversal', finance, validate(idSchema, 'params'), validate(reversalSchema), reverseFinancialRecord);

router.use(errorHandler);

export default router;
