import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { usePendingWorkBackLink } from '../hooks/use-pending-work-back-link.js';
import { useResource } from '../hooks/use-resource.js';
import { advisorLabel, cairoTimestamp, getStudent, safeResultsUrl } from '../services/student-service.js';
import SchedulingPreferencesPanel from '../components/scheduling-preferences-panel.jsx';
import BachelorProjectPanel from '../components/bachelor-project-panel.jsx';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { updateAccountStatus } from '../services/user-account-service.js';
import SavedDraftsPanel from '../components/saved-drafts-panel.jsx';
import AdvisingDetailsPanel from '../components/advising-details-panel.jsx';
import ScheduleActivityPanel from '../components/schedule-activity-panel.jsx';
import SemesterGpaPanel from '../components/semester-gpa-panel.jsx';
import StudentPagesPanel from '../components/student-pages-panel.jsx';
import { formatAdvisingReasons } from '../utils/format.js';


export default function StudentDetailsPage() {
  const pendingWorkBack = usePendingWorkBackLink();
  const { user } = useAuth();
  const { studentId } = useParams();
  const [params] = useSearchParams();
  const returnTo = safeResultsUrl(params.get('returnTo'));
  const { data, status, error, retry } = useResource(getStudent, [studentId]);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusChange, setStatusChange] = useState(null);
  const [dialogError, setDialogError] = useState(null);
  const [draftRefresh, setDraftRefresh] = useState(0);
  // Req 118: a saved semester GPA can change the standing without reloading the page
  const [standingChange, setStandingChange] = useState(null);
  const student = data?.student && {
    ...data.student,
    ...(statusChange?.resource === data ? { accountStatus: statusChange.accountStatus } : {}),
    ...(standingChange?.resource === data ? { academicStanding: standingChange.academicStanding } : {}),
  };
  const isActive = student?.accountStatus === 'Active';
  async function changeStatus() {
    if (saving || user.role !== 'administrator' || !student?.id) return;
    setSaving(true); setDialogError(null);
    try {
      await updateAccountStatus(student.id, !isActive);
      setStatusChange({ resource: data, accountStatus: isActive ? 'Inactive' : 'Active' });
      setConfirming(false);
      retry();
    } catch (failure) { setDialogError(failure.message); }
    finally { setSaving(false); }
  }
  const isAdvisingStudent = student?.studentType === 'Advising';
  const canAdvise = ['advisor', 'coordinator'].includes(user.role) && isAdvisingStudent;
  const details = student ? {
    'Full name': student.fullName, Email: student.email, 'Student ID': student.studentId,
    'Student type': student.studentType, Major: student.major ?? 'Undeclared',
    'Current semester': student.currentSemester ?? 'Not available', 'Assigned advisor': advisorLabel(student),
    ...(isAdvisingStudent ? { 'Advising reasons': (student.advisingReasons ?? []).length
      ? formatAdvisingReasons(student.advisingReasons)
      : 'None recorded' } : {}),
    'Academic standing': student.academicStanding ?? 'Not available', 'Account status': student.accountStatus,
    'Workflow status': student.workflowStatus ?? 'Not available', 'Blocking step': student.blockingStep ?? 'Not available',
    'Last updated': cairoTimestamp(student.lastUpdated),
    'Source term': data.term ? `${data.term.season} ${data.term.academicYear}` : 'Not available',
  } : {};
  // Req 123: Coordinators and Administrators see the student's schedule activity at the end of the page.
  // The Coordinator has other panels above it, so the Student pages panel has a button that jumps down to it.
  const canSeeActivity = ['coordinator', 'administrator'].includes(user.role) && isAdvisingStudent;
  const actions = user.role === 'administrator' && student ? <button className={`button ${isActive ? 'button-danger' : 'button-secondary'}`} type="button" disabled={saving} onClick={() => { setDialogError(null); setConfirming(true); }}>{isActive ? 'Deactivate account' : 'Activate account'}</button> : null;
  return <section className="page-stack" aria-label="Student details">
    <PageHeading eyebrow="Workspace" title={user.role === 'advisor' ? 'Advising details' : 'Student details'} description={canAdvise ? 'Review academic and advising information and manage bachelor-project selection for eligible students.' : user.role === 'administrator' ? 'Student information and account access. Academic history is retained when an account is deactivated.' : 'General student information. Read-only.'} backTo={returnTo} backLabel="Back to student results" {...pendingWorkBack} actions={actions} />
    <ConfirmationDialog open={confirming && Boolean(student)} title={isActive ? 'Deactivate account?' : 'Activate account?'} confirmLabel={isActive ? 'Deactivate account' : 'Activate account'} tone={isActive ? 'danger' : 'primary'} busy={saving} error={dialogError} onCancel={() => setConfirming(false)} onConfirm={changeStatus}>
      {student && <><p><strong>{student.fullName}</strong><br />{student.email}<br />Student ID: {student.studentId}</p><p>{isActive ? 'Their next protected request will be blocked and they will be unable to log in. All academic, scheduling and audit history is retained.' : 'They will be able to log in and access their account again.'}</p></>}
    </ConfirmationDialog>
    <ResourceState status={status} error={error} onRetry={retry}>
      {student && <><section className="panel"><h2>{student.fullName}</h2><dl className="detail-grid student-details">{Object.entries(details).map(([label, value]) => <div className="detail-item" key={label}><dt className="detail-label">{label}</dt><dd className="detail-value">{value}</dd></div>)}</dl></section>
        {canAdvise && <StudentPagesPanel user={user} studentId={student.studentId} returnTo={returnTo} />}
        {['advisor', 'coordinator'].includes(user.role) && student.studentType === 'Advising' && <SchedulingPreferencesPanel studentId={student.studentId} />}
        {canAdvise && <BachelorProjectPanel key={student.studentId} studentId={student.studentId} onSaved={() => setDraftRefresh((current) => current + 1)} />}
        {canAdvise && <SavedDraftsPanel key={`saved-drafts:${student.studentId}:${draftRefresh}`} studentId={student.studentId} returnTo={returnTo} />}
        {['advisor', 'coordinator', 'administrator'].includes(user.role) && isAdvisingStudent && <AdvisingDetailsPanel studentId={student.studentId} />}
        {canSeeActivity && <ScheduleActivityPanel studentId={student.studentId} />}
        {user.role === 'administrator' && <SemesterGpaPanel studentId={student.studentId} onSaved={(result) => setStandingChange({ resource: data, academicStanding: result.student.academicStanding })} />}
      </>}
    </ResourceState>
  </section>;
}
