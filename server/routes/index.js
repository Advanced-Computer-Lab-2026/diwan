import { Router } from 'express';
import authRoutes from './auth-routes.js';
import userRoutes from './user-routes.js';
import notificationRoutes from './notification-routes.js';
import walletRoutes from './wallet-routes.js';
import studentRoutes from './student-routes.js';
import advisorRoutes from './advisor-routes.js';
import termRoutes from './term-routes.js';
import courseRoutes from './course-routes.js';
import courseOfferingRoutes from './course-offering-routes.js';
import scheduleTemplateRoutes from './schedule-template-routes.js';
import scheduleRoutes from './schedule-routes.js';
import advisingStudentRoutes from './advising-student-routes.js';
import schedulingPreferenceRoutes from './scheduling-preference-routes.js';

// Every feature area is mounted here once, so owners only edit their own route file.
const router = Router();

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/notifications', notificationRoutes);
router.use('/wallet', walletRoutes);
router.use('/students', studentRoutes);
router.use('/advisors', advisorRoutes);
router.use('/terms', termRoutes);
router.use('/courses', courseRoutes);
router.use('/course-offerings', courseOfferingRoutes);
router.use('/schedule-templates', scheduleTemplateRoutes);
router.use('/schedules', scheduleRoutes);
router.use('/advising-students', advisingStudentRoutes);
router.use('/scheduling-preferences', schedulingPreferenceRoutes);

export default router;
