import { Navigate, Outlet, Route, Routes, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from './context/auth-context.jsx';
import { canViewAcademicHistory, canViewStudentDetails, canViewStudentDirectory, canViewWallet, canViewWorkflowDashboard } from './services/access.js';
import { ResourceState } from './components/resource-state.jsx';
import AppShell from './components/app-shell.jsx';
import WeeklySchedulePage from './pages/weekly-schedule-page.jsx';
import LoginPage from './pages/login-page.jsx';
import ForgotPasswordPage from './pages/forgot-password-page.jsx';
import OverviewPage from './pages/overview-page.jsx';
import ProfilePage from './pages/profile-page.jsx';
import NotificationsPage from './pages/notifications-page.jsx';
import StudentDirectoryPage from './pages/student-directory-page.jsx';
import StudentDetailsPage from './pages/student-details-page.jsx';
import AcademicHistoryPage from './pages/academic-history-page.jsx';
import TranscriptPage from './pages/transcript-page.jsx';
import WalletPage from './pages/wallet-page.jsx';
import CourseOfferingsPage from './pages/course-offerings-page.jsx';
import CourseOfferingDetailPage from './pages/course-offering-detail-page.jsx';
import CourseOfferingFormPage from './pages/course-offering-form-page.jsx';
import CourseOfferingSlotFormPage from './pages/course-offering-slot-form-page.jsx';
import PlannedPage from './pages/planned-page.jsx';
import StatusPage from './pages/status-page.jsx';
import ScheduleTemplatesPage from './pages/schedule-templates-page.jsx';
import SwapGroupsPage from './pages/swap-groups-page.jsx';
import AdvisorsPage from './pages/advisors-page.jsx';
import AdvisorAssignmentsPage from './pages/advisor-assignments-page.jsx';
import MyAdvisorPage from './pages/my-advisor-page.jsx';
import UserAccountsPage from './pages/user-accounts-page.jsx';
import SchedulingPreferencesPage from './pages/scheduling-preferences-page.jsx';
import StudentSchedulingPreferencesPage from './pages/student-scheduling-preferences-page.jsx';
import StudentMandatoryCoursesPage from './pages/student-mandatory-courses-page.jsx';
import StudentEligibleCoursesPage from './pages/student-eligible-courses-page.jsx';
import CoursesPage from './pages/courses-page.jsx';
import CourseDetailPage from './pages/course-detail-page.jsx';
import CourseFormPage from './pages/course-form-page.jsx';
import CourseImportPage from './pages/course-import-page.jsx';
import TermsPage from './pages/terms-page.jsx';
import TermFormPage from './pages/term-form-page.jsx';
import AdvisingSchedulePage from './pages/advising-schedule-page.jsx';
import MandatoryCourseRemovalsPage from './pages/mandatory-course-removals-page.jsx';
import MandatoryCourseRemovalDetailPage from './pages/mandatory-course-removal-detail-page.jsx';
import ExtraHoursRequestsPage from './pages/extra-hours-requests-page.jsx';
import ExtraHoursRequestDetailPage from './pages/extra-hours-request-detail-page.jsx';
import ExtraHoursRequestFormPage from './pages/extra-hours-request-form-page.jsx';
import MyExtraHoursRequestsPage from './pages/my-extra-hours-requests-page.jsx';
import MyExtraHoursRequestDetailPage from './pages/my-extra-hours-request-detail-page.jsx';
import MyExitExamRequestsPage from './pages/my-exit-exam-requests-page.jsx';
import ExitExamRequestFormPage from './pages/exit-exam-request-form-page.jsx';
import ExitExamRequestsPage from './pages/exit-exam-requests-page.jsx';
import ExitExamRequestDetailPage from './pages/exit-exam-request-detail-page.jsx';
import ExtraHoursPaymentPage from './pages/extra-hours-payment-page.jsx';
import MyPaymentsPage from './pages/my-payments-page.jsx';
import MyPaymentPage from './pages/my-payment-page.jsx';
import PaymentGatewayPage from './pages/payment-gateway-page.jsx';
import FinancialRecordsPage from './pages/financial-records-page.jsx';
import FinancialRecordDetailPage from './pages/financial-record-detail-page.jsx';
import SlotChangeRequestsPage from './pages/slot-change-requests-page.jsx';
import SlotChangeRequestsStaffPage, { SlotChangeRequestDetailPage } from './pages/slot-change-requests-staff-page.jsx';
import StudentCourseSlotsPage from './pages/student-course-slots-page.jsx';
import ScheduleActivityPage from './pages/schedule-activity-page.jsx';
import GraduationPlansPage from './pages/graduation-plans-page.jsx';
import GraduationPlanDetailPage from './pages/graduation-plan-detail-page.jsx';
import GraduationPlanFormPage from './pages/graduation-plan-form-page.jsx';
import MyGraduationPlanPage from './pages/my-graduation-plan-page.jsx';
import WorkflowDashboardPage from './pages/workflow-dashboard-page.jsx';
import TermDetailPage from './pages/term-detail-page.jsx';
import LecturePairingsPage from './pages/lecture-pairings-page.jsx';
import LecturePairingDetailPage from './pages/lecture-pairing-detail-page.jsx';
import MyRequestsPage from './pages/my-requests-page.jsx';
import StudentBachelorProjectPage from './pages/student-bachelor-project-page.jsx';
import GpaCalculatorPage from './pages/gpa-calculator-page.jsx';
import MyMajorChangeRequestsPage from './pages/my-major-change-requests-page.jsx';
import MajorChangeRequestsPage from './pages/major-change-requests-page.jsx';
import MajorChangeRequestDetailPage from './pages/major-change-request-detail-page.jsx';
import OfficeHoursPage from './pages/office-hours-page.jsx';
import MyOfficeHoursPage from './pages/my-office-hours-page.jsx';
import MyInstructorsPage from './pages/my-instructors-page.jsx';
import InstructorsPage from './pages/instructors-page.jsx';
import InstructorFormPage from './pages/instructor-form-page.jsx';
import MyAdvisingFeedbackPage from './pages/my-advising-feedback-page.jsx';
import AdvisingFeedbackPage from './pages/advising-feedback-page.jsx';
import AdvisingFeedbackDetailPage from './pages/advising-feedback-detail-page.jsx';
import ReceivedAdvisingFeedbackPage from './pages/received-advising-feedback-page.jsx';

function SessionGuard() {
  const { user, status, error, retry } = useAuth();
  if (status !== 'success') return <main className="main-content"><ResourceState status={status} error={error} onRetry={retry} /></main>;
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}

function AcademicGuard({ children }) {
  const { user } = useAuth();
  const { studentId } = useParams();
  return canViewAcademicHistory(user, studentId) ? children : <StatusPage denied />;
}

function DirectoryGuard() {
  const { user } = useAuth();
  return canViewStudentDirectory(user) ? <StudentDirectoryPage /> : <StatusPage denied />;
}

function RoleGuard({ roles }) {
  const { user } = useAuth();
  return roles.includes(user.role) ? <Outlet /> : <StatusPage denied />;
}

function WorkflowDashboardGuard() {
  const { user } = useAuth();
  return canViewWorkflowDashboard(user) ? <WorkflowDashboardPage /> : <StatusPage denied />;
}

function WalletGuard() {
  const { user } = useAuth();
  return canViewWallet(user) ? <WalletPage /> : <StatusPage denied />;
}

function DetailsGuard() {
  const { user } = useAuth();
  return canViewStudentDetails(user) ? <StudentDetailsPage /> : <StatusPage denied />;
}

function SchedulingPreferencesGuard() {
  const { user } = useAuth();
  return user.role === 'advising-student' ? <SchedulingPreferencesPage /> : <StatusPage denied />;
}

function StudentSchedulingPreferencesGuard() {
  const { user } = useAuth();
  return ['advisor', 'coordinator'].includes(user.role) ? <StudentSchedulingPreferencesPage /> : <StatusPage denied />;
}

function StudentMandatoryCoursesGuard() {
  const { user } = useAuth();
  return ['advisor', 'coordinator'].includes(user.role) ? <StudentMandatoryCoursesPage /> : <StatusPage denied />;
}

function AdminGuard() {
  const { user } = useAuth();
  return user.role === 'administrator' ? <Outlet /> : <StatusPage denied />;
}

// The swap requests page is now the "Requests for your group" and "My requests" tabs of /swaps; old links still work
function SwapRequestsRedirect() {
  const [params] = useSearchParams();
  return <Navigate to={params.get('tab') === 'mine' ? '/swaps?tab=mine' : '/swaps?tab=open'} replace />;
}

function SlotChangeRequestsRoute() {
  const { user } = useAuth();
  return user.role === 'advising-student'
    ? <SlotChangeRequestsPage />
    : <SlotChangeRequestsStaffPage />;
}

export default function App() {
  return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route element={<SessionGuard />}>
          <Route element={<AppShell />}>
            <Route index element={<OverviewPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="schedule" element={<WeeklySchedulePage />} />
            <Route path="students/:studentId/schedule" element={<WeeklySchedulePage />} />
            <Route path="students" element={<DirectoryGuard />} />
            <Route path="students/:studentId" element={<DetailsGuard />} />
            <Route path="academic-history/:studentId" element={<AcademicGuard><AcademicHistoryPage /></AcademicGuard>} />
            <Route path="academic-history/:studentId/transcript" element={<AcademicGuard><TranscriptPage /></AcademicGuard>} />
            <Route element={<RoleGuard roles={['coordinator']} />}>
              <Route path="advisors" element={<AdvisorsPage />} />
              <Route path="advisor-assignments" element={<AdvisorAssignmentsPage />} />
              <Route path="schedule-templates" element={<ScheduleTemplatesPage />} />
              <Route path="mandatory-course-removals" element={<MandatoryCourseRemovalsPage />} />
              <Route path="mandatory-course-removals/:removalId" element={<MandatoryCourseRemovalDetailPage />} />
              <Route path="exit-exam-requests" element={<ExitExamRequestsPage />} />
              <Route path="exit-exam-requests/:requestId" element={<ExitExamRequestDetailPage />} />
              <Route path="workflow-dashboard" element={<WorkflowDashboardGuard />} />
              <Route path="major-change-requests" element={<MajorChangeRequestsPage />} />
              <Route path="major-change-requests/:requestId" element={<MajorChangeRequestDetailPage />} />
              <Route path="advising-feedback" element={<AdvisingFeedbackPage />} />
              <Route path="advising-feedback/:advisorId" element={<AdvisingFeedbackDetailPage />} />
            </Route>
            <Route element={<RoleGuard roles={['normal-student']} />}>
              <Route path="swaps" element={<SwapGroupsPage />} />
              <Route path="swap-requests" element={<SwapRequestsRedirect />} />
            </Route>
            <Route element={<RoleGuard roles={['advising-student']} />}>
              <Route path="my-requests" element={<MyRequestsPage />} />
              <Route path="my-advisor" element={<MyAdvisorPage />} />
              <Route path="my-extra-hours-requests" element={<MyExtraHoursRequestsPage />} />
              <Route path="my-exit-exam-requests" element={<MyExitExamRequestsPage />} />
              <Route path="my-extra-hours-requests/:requestId" element={<MyExtraHoursRequestDetailPage />} />
              <Route path="my-graduation-plan" element={<MyGraduationPlanPage />} />
              <Route path="my-extra-hours-requests/:requestId/payment" element={<ExtraHoursPaymentPage />} />
              <Route path="my-payments" element={<MyPaymentsPage />} />
              <Route path="my-payments/:paymentId" element={<MyPaymentPage />} />
              <Route path="payment-gateway/:sessionId" element={<PaymentGatewayPage />} />
              <Route path="slot-change-requests/new" element={<Navigate to="/slot-change-requests" replace />} />
              <Route path="my-office-hours" element={<MyOfficeHoursPage />} />
              <Route path="my-advising-feedback" element={<MyAdvisingFeedbackPage />} />
            </Route>
            <Route element={<RoleGuard roles={['advising-student', 'advisor', 'coordinator']} />}>
              <Route path="slot-change-requests" element={<SlotChangeRequestsRoute />} />
            </Route>
            <Route element={<RoleGuard roles={['administrator']} />}>
              <Route path="user-accounts" element={<UserAccountsPage />} />
              <Route path="course-offerings" element={<CourseOfferingsPage />} />
              <Route path="course-offerings/new" element={<CourseOfferingFormPage />} />
              <Route path="course-offerings/:offeringId" element={<CourseOfferingDetailPage />} />
              <Route path="course-offerings/:offeringId/edit" element={<CourseOfferingFormPage />} />
              <Route path="course-offerings/:offeringId/groups/new" element={<CourseOfferingSlotFormPage />} />
              <Route path="course-offerings/:offeringId/groups/:slotId/edit" element={<CourseOfferingSlotFormPage />} />
              <Route path="instructors" element={<InstructorsPage />} />
              <Route path="instructors/new" element={<InstructorFormPage />} />
              <Route path="instructors/:instructorId/edit" element={<InstructorFormPage />} />
            </Route>
            <Route path="wallet" element={<WalletGuard />} />
            <Route path="scheduling-preferences" element={<SchedulingPreferencesGuard />} />
            <Route path="scheduling-preferences/:studentId" element={<StudentSchedulingPreferencesGuard />} />
            <Route path="mandatory-courses/:studentId" element={<StudentMandatoryCoursesGuard />} />
            <Route element={<RoleGuard roles={['advisor', 'coordinator']} />}>
              <Route path="eligible-courses/:studentId" element={<StudentEligibleCoursesPage />} />
              <Route path="eligible-courses/:studentId/courses/:courseId/slots" element={<StudentCourseSlotsPage />} />
            </Route>
            <Route path="modules/offerings" element={<Navigate to="/course-offerings" replace />} />
            <Route element={<AdminGuard />}>
              <Route path="catalogue" element={<CoursesPage />} />
              <Route path="catalogue/new" element={<CourseFormPage />} />
              <Route path="catalogue/import" element={<CourseImportPage />} />
              <Route path="catalogue/:courseId" element={<CourseDetailPage />} />
              <Route path="catalogue/:courseId/edit" element={<CourseFormPage />} />
              <Route path="terms" element={<TermsPage />} />
              <Route path="terms/new" element={<TermFormPage />} />
              <Route path="terms/:termId/edit" element={<TermFormPage />} />
              <Route path="terms/:termId" element={<TermDetailPage />} />
            </Route>
            <Route element={<RoleGuard roles={['advisor', 'coordinator']} />}>
              <Route path="students/:studentId/advising-schedule" element={<AdvisingSchedulePage />} />
              <Route path="students/:studentId/bachelor-project" element={<StudentBachelorProjectPage />} />
              <Route path="extra-hours-requests" element={<ExtraHoursRequestsPage />} />
              <Route path="extra-hours-requests/:requestId" element={<ExtraHoursRequestDetailPage />} />
              <Route path="slot-change-requests/:requestId" element={<SlotChangeRequestDetailPage />} />
              <Route path="graduation-plans" element={<GraduationPlansPage />} />
              <Route path="graduation-plans/:planId" element={<GraduationPlanDetailPage />} />
            </Route>
            <Route element={<RoleGuard roles={['advisor']} />}>
              <Route path="students/:studentId/extra-hours-requests/new" element={<ExtraHoursRequestFormPage />} />
              <Route path="students/:studentId/exit-exam-requests/new" element={<ExitExamRequestFormPage />} />
              <Route path="students/:studentId/graduation-plan" element={<GraduationPlanFormPage />} />
              <Route path="office-hours" element={<OfficeHoursPage />} />
              <Route path="received-advising-feedback" element={<ReceivedAdvisingFeedbackPage />} />
            </Route>
            <Route element={<RoleGuard roles={['coordinator', 'administrator']} />}>
              <Route path="financial-records" element={<FinancialRecordsPage />} />
              <Route path="financial-records/:recordId" element={<FinancialRecordDetailPage />} />
              <Route path="schedule-activity" element={<ScheduleActivityPage />} />
              <Route path="lecture-pairings" element={<LecturePairingsPage />} />
              <Route path="lecture-pairings/:offeringId" element={<LecturePairingDetailPage />} />
            </Route>
            <Route element={<RoleGuard roles={['normal-student', 'advising-student']} />}>
              <Route path="gpa-calculator" element={<GpaCalculatorPage />} />
              <Route path="my-major-change-requests" element={<MyMajorChangeRequestsPage />} />
              <Route path="my-instructors" element={<MyInstructorsPage />} />
            </Route>
            <Route path="modules/:moduleId" element={<PlannedPage />} />
            <Route path="access-denied" element={<StatusPage denied />} />
            <Route path="*" element={<StatusPage />} />
          </Route>
        </Route>
      </Routes>
  );
}
