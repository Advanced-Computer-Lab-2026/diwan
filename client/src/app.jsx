import { Navigate, Outlet, Route, Routes, useParams } from 'react-router-dom';
import { useAuth } from './context/auth-context.jsx';
import { canManageCourseOfferings, canViewAcademicHistory, canViewStudentDirectory } from './services/access.js';
import AppShell from './components/app-shell.jsx';
import LoginPage from './pages/login-page.jsx';
import OverviewPage from './pages/overview-page.jsx';
import ProfilePage from './pages/profile-page.jsx';
import NotificationsPage from './pages/notifications-page.jsx';
import StudentDirectoryPage from './pages/student-directory-page.jsx';
import AcademicHistoryPage from './pages/academic-history-page.jsx';
import TranscriptPage from './pages/transcript-page.jsx';
import CourseOfferingsPage from './pages/course-offerings-page.jsx';
import CourseOfferingDetailPage from './pages/course-offering-detail-page.jsx';
import PlannedPage from './pages/planned-page.jsx';
import StatusPage from './pages/status-page.jsx';

function SessionGuard() {
  const { user } = useAuth();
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

function OfferingsGuard({ children }) {
  const { user } = useAuth();
  return canManageCourseOfferings(user) ? children : <StatusPage denied />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<SessionGuard />}>
        <Route element={<AppShell />}>
          <Route index element={<OverviewPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="students" element={<DirectoryGuard />} />
          <Route path="academic-history/:studentId" element={<AcademicGuard><AcademicHistoryPage /></AcademicGuard>} />
          <Route path="academic-history/:studentId/transcript" element={<AcademicGuard><TranscriptPage /></AcademicGuard>} />
          <Route path="course-offerings" element={<OfferingsGuard><CourseOfferingsPage /></OfferingsGuard>} />
          <Route path="course-offerings/:offeringId" element={<OfferingsGuard><CourseOfferingDetailPage /></OfferingsGuard>} />
          <Route path="modules/offerings" element={<Navigate to="/course-offerings" replace />} />
          <Route path="modules/:moduleId" element={<PlannedPage />} />
          <Route path="access-denied" element={<StatusPage denied />} />
          <Route path="*" element={<StatusPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
