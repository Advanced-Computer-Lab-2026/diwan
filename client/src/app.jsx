import { Navigate, Outlet, Route, Routes, useParams } from 'react-router-dom';
import { useAuth } from './context/auth-context.jsx';
import { DemoProvider } from './context/demo-context.jsx';
import { canViewAcademicHistory, canViewStudentDirectory } from './services/access.js';
import AppShell from './components/app-shell.jsx';
import LoginPage from './pages/login-page.jsx';
import OverviewPage from './pages/overview-page.jsx';
import ProfilePage from './pages/profile-page.jsx';
import StudentDirectoryPage from './pages/student-directory-page.jsx';
import AcademicHistoryPage from './pages/academic-history-page.jsx';
import TranscriptPage from './pages/transcript-page.jsx';
import PlannedPage from './pages/planned-page.jsx';
import StatusPage from './pages/status-page.jsx';
import CoursesPage from './pages/courses-page.jsx';
import CourseDetailPage from './pages/course-detail-page.jsx';
import CourseFormPage from './pages/course-form-page.jsx';
import CourseImportPage from './pages/course-import-page.jsx';
import TermsPage from './pages/terms-page.jsx';
import TermFormPage from './pages/term-form-page.jsx';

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

function AdminGuard() {
  const { user } = useAuth();
  return user.role === 'administrator' ? <Outlet /> : <StatusPage denied />;
}

export default function App() {
  const { user } = useAuth();
  return (
    <DemoProvider key={user?.id ?? 'guest'}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<SessionGuard />}>
          <Route element={<AppShell />}>
            <Route index element={<OverviewPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="students" element={<DirectoryGuard />} />
            <Route path="academic-history/:studentId" element={<AcademicGuard><AcademicHistoryPage /></AcademicGuard>} />
            <Route path="academic-history/:studentId/transcript" element={<AcademicGuard><TranscriptPage /></AcademicGuard>} />
            <Route element={<AdminGuard />}>
              <Route path="catalogue" element={<CoursesPage />} />
              <Route path="catalogue/new" element={<CourseFormPage />} />
              <Route path="catalogue/import" element={<CourseImportPage />} />
              <Route path="catalogue/:courseId" element={<CourseDetailPage />} />
              <Route path="catalogue/:courseId/edit" element={<CourseFormPage />} />
              <Route path="terms" element={<TermsPage />} />
              <Route path="terms/new" element={<TermFormPage />} />
              <Route path="terms/:termId/edit" element={<TermFormPage />} />
            </Route>
            <Route path="modules/:moduleId" element={<PlannedPage />} />
            <Route path="access-denied" element={<StatusPage denied />} />
            <Route path="*" element={<StatusPage />} />
          </Route>
        </Route>
      </Routes>
    </DemoProvider>
  );
}
