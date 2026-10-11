import express from 'express';
import { protect, authorize } from '../middleware/auth-middleware.js';
import { addAdvisor, listAdvisors, lookupAdvisor, removeAdvisor } from '../controllers/advisor-controller.js';
import {
  assignAdvisor,
  getAssignmentHistory,
  getMyAdvisor,
  listAssignments,
} from '../controllers/advisor-assignment-controller.js';

const router = express.Router();

const coordinatorOnly = [protect, authorize('coordinator')];

// Req 15: an advising student's own advisor
router.get('/my-advisor', protect, authorize('student'), getMyAdvisor);

// Req 14: assign or reassign advisors to advising students
router.get('/assignments', ...coordinatorOnly, listAssignments);
router.put('/assignments/:studentId', ...coordinatorOnly, assignAdvisor);
router.get('/assignments/:studentId/history', ...coordinatorOnly, getAssignmentHistory);

// Reqs 11-12: add or remove advisors from the advising system
router.get('/', ...coordinatorOnly, listAdvisors);
router.get('/lookup', ...coordinatorOnly, lookupAdvisor);
router.post('/', ...coordinatorOnly, addAdvisor);
router.delete('/:email', ...coordinatorOnly, removeAdvisor);

export default router;
