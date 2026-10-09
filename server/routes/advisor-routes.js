import express from 'express';
import { protect, authorize } from '../middleware/auth-middleware.js';
import { addAdvisor, listAdvisors, lookupAdvisor, removeAdvisor } from '../controllers/advisor-controller.js';

const router = express.Router();

const coordinatorOnly = [protect, authorize('coordinator')];

// Reqs 11-12: add or remove advisors from the advising system
router.get('/', ...coordinatorOnly, listAdvisors);
router.get('/lookup', ...coordinatorOnly, lookupAdvisor);
router.post('/', ...coordinatorOnly, addAdvisor);
router.delete('/:email', ...coordinatorOnly, removeAdvisor);

export default router;
