import { Router } from 'express';
import requireAuth from '../middleware/require-auth.js';
import requireRole from '../middleware/require-role.js';
import validate from '../middleware/validate.js';
import { ROLES } from '../config/constants.js';
import {
  listAdvisorsSchema,
  advisorEmailQuerySchema,
  advisorEmailBodySchema,
  advisorEmailParamsSchema,
  listAssignmentsSchema,
  studentIdParamsSchema,
  assignAdvisorBodySchema,
} from '../validators/advisor-validators.js';
import {
  listAdvisors,
  lookupAdvisor,
  addAdvisor,
  removeAdvisor,
} from '../controllers/advisor-controller.js';
import {
  listAssignments,
  assignAdvisor,
  getAssignmentHistory,
  getMyAdvisor,
} from '../controllers/advisor-assignment-controller.js';

// Owner: slot E (reqs 11-15)
const router = Router();

const coordinatorOnly = [requireAuth, requireRole(ROLES.COORDINATOR)];

// Req 15: an advising student's own advisor.
router.get('/my-advisor', requireAuth, requireRole(ROLES.STUDENT), getMyAdvisor);

// Req 14: assign or reassign advisors to advising students.
router.get('/assignments', ...coordinatorOnly, validate({ query: listAssignmentsSchema }), listAssignments);
router.put(
  '/assignments/:studentId',
  ...coordinatorOnly,
  validate({ params: studentIdParamsSchema, body: assignAdvisorBodySchema }),
  assignAdvisor,
);
router.get(
  '/assignments/:studentId/history',
  ...coordinatorOnly,
  validate({ params: studentIdParamsSchema }),
  getAssignmentHistory,
);

// Reqs 11-12: add or remove advisors from the advising system.
router.get('/', ...coordinatorOnly, validate({ query: listAdvisorsSchema }), listAdvisors);
router.get('/lookup', ...coordinatorOnly, validate({ query: advisorEmailQuerySchema }), lookupAdvisor);
router.post('/', ...coordinatorOnly, validate({ body: advisorEmailBodySchema }), addAdvisor);
router.delete('/:email', ...coordinatorOnly, validate({ params: advisorEmailParamsSchema }), removeAdvisor);

export default router;
