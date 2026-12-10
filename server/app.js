import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import scheduleRoutes from './routes/schedule-routes.js';
import authRoutes from './routes/auth-routes.js';
import studentRoutes from './routes/student-routes.js';
import notificationRoutes from './routes/notification-routes.js';
import walletRoutes from './routes/wallet-routes.js';
import schedulingPreferenceRoutes from './routes/scheduling-preference-routes.js';
import './models/index.js';
import scheduleTemplateRoutes from './routes/schedule-template-routes.js';
import advisorRoutes from './routes/advisor-routes.js';
import userRoutes from './routes/user-routes.js';
import courseOfferingRoutes from './routes/course-offering-routes.js';
import courseRoutes from './routes/course-routes.js';
import termRoutes from './routes/term-routes.js';
import mandatoryCourseRoutes from './routes/mandatory-course-routes.js';
import academicHistoryRoutes from './routes/academic-history-routes.js';
import swapRoutes from './routes/swap-routes.js';
import bachelorProjectRoutes from './routes/bachelor-project-routes.js';
import eligibleCourseRoutes from './routes/eligible-course-routes.js';
import savedDraftRoutes from './routes/saved-draft-routes.js';
import slotAssignmentRoutes from './routes/slot-assignment-routes.js';
import advisingScheduleRoutes from './routes/advising-schedule-routes.js';
import mandatoryCourseRemovalRoutes from './routes/mandatory-course-removal-routes.js';
import extraHoursRequestRoutes from './routes/extra-hours-request-routes.js';
import exitExamRequestRoutes from './routes/exit-exam-request-routes.js';
import semesterGpaRoutes from './routes/semester-gpa-routes.js';
import paymentRoutes from './routes/payment-routes.js';
import financialRecordRoutes from './routes/financial-record-routes.js';
import slotChangeRequestRoutes from './routes/slot-change-request-routes.js';
import scheduleActivityRoutes from './routes/schedule-activity-routes.js';
import graduationPlanRoutes from './routes/graduation-plan-routes.js';
import lecturePairingRoutes from './routes/lecture-pairing-routes.js';
import calendarRoutes from './routes/calendar-routes.js';
import workflowDashboardRoutes from './routes/workflow-dashboard-routes.js';
import advisingDetailsRoutes from './routes/advising-details-routes.js';
import gpaCalculatorRoutes from './routes/gpa-calculator-routes.js';
import majorChangeRequestRoutes from './routes/major-change-request-routes.js';
import officeHourRoutes from './routes/office-hour-routes.js';
import instructorRoutes from './routes/instructor-routes.js';
import advisingFeedbackRoutes from './routes/advising-feedback-routes.js';

const app = express();

app.use(cors({ origin: process.env.CLIENT_URL || 'http://127.0.0.1:5173', credentials: true }));
app.use(express.json());
app.use(cookieParser());
// Schedule views (reqs 31-33), mounted after the cookie parser that protect needs
app.use('/api/schedules', scheduleRoutes);

app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'Server is running',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/scheduling-preferences', schedulingPreferenceRoutes);
app.use('/api/schedule-templates', scheduleTemplateRoutes);
app.use('/api/advisors', advisorRoutes);
app.use('/api/users', userRoutes);
app.use('/api/course-offerings', courseOfferingRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/terms', termRoutes);
app.use('/api/mandatory-courses', mandatoryCourseRoutes);
app.use('/api/academic-history', academicHistoryRoutes);
app.use('/api/swaps', swapRoutes);
app.use('/api/bachelor-projects', bachelorProjectRoutes);
app.use('/api/eligible-courses', eligibleCourseRoutes);
app.use('/api/saved-drafts', savedDraftRoutes);
app.use('/api/slot-assignments', slotAssignmentRoutes);
app.use('/api/advising-schedules', advisingScheduleRoutes);
app.use('/api/mandatory-course-removals', mandatoryCourseRemovalRoutes);
app.use('/api/extra-hours-requests', extraHoursRequestRoutes);
app.use('/api/exit-exam-requests', exitExamRequestRoutes);
app.use('/api/semester-gpas', semesterGpaRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/financial-records', financialRecordRoutes);
app.use('/api/slot-change-requests', slotChangeRequestRoutes);
app.use('/api/schedule-activity', scheduleActivityRoutes);
app.use('/api/graduation-plans', graduationPlanRoutes);
app.use('/api/lecture-pairings', lecturePairingRoutes);
app.use('/api/calendar', calendarRoutes);
app.use('/api/workflow-dashboard', workflowDashboardRoutes);
app.use('/api/advising-schedules', advisingDetailsRoutes);
app.use('/api/gpa-calculator', gpaCalculatorRoutes);
app.use('/api/major-change-requests', majorChangeRequestRoutes);
app.use('/api/office-hours', officeHourRoutes);
app.use('/api/instructors', instructorRoutes);
app.use('/api/advising-feedback', advisingFeedbackRoutes);
export default app;
