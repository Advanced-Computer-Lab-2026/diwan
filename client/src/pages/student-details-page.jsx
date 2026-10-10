import { Link, useParams, useSearchParams } from 'react-router-dom';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { advisorLabel, cairoTimestamp, getStudent, safeResultsUrl, withResultsUrl } from '../services/student-service.js';
import SchedulingPreferencesPanel from '../components/scheduling-preferences-panel.jsx';

export default function StudentDetailsPage() {
  const { user } = useAuth();
  const { studentId } = useParams();
  const [params] = useSearchParams();
  const returnTo = safeResultsUrl(params.get('returnTo'));
  const { data, status, error, retry } = useResource(getStudent, [studentId]);
  const student = data?.student;
  const details = student ? {
    'Full name': student.fullName, Email: student.email, 'Student ID': student.studentId,
    'Student type': student.studentType, Major: student.major ?? 'Undeclared',
    'Current semester': student.currentSemester ?? 'Not available', 'Assigned advisor': advisorLabel(student),
    'Academic standing': student.academicStanding ?? 'Not available', 'Account status': student.accountStatus,
    'Workflow status': student.workflowStatus ?? 'Not available', 'Blocking step': student.blockingStep ?? 'Not available',
    'Last updated': cairoTimestamp(student.lastUpdated),
    'Source term': data.term ? `${data.term.season} ${data.term.academicYear}` : 'Not available',
  } : {};
  return <section className="page-stack" aria-label="Student details">
    <PageHeading eyebrow="Student record" title="Student details" description="General student information. Read-only." backTo={returnTo} backLabel="Back to student results" actions={user.role === 'coordinator' && student?.studentType === 'Advising' ? <Link className="button button-primary" to={withResultsUrl(`/academic-history/${encodeURIComponent(student.studentId)}`, returnTo)}>Academic history</Link> : null} />
    <ResourceState status={status} error={error} onRetry={retry}>
      {student && <><section className="panel"><h2>{student.fullName}</h2><dl className="detail-grid student-details">{Object.entries(details).map(([label, value]) => <div className="detail-item" key={label}><dt className="detail-label">{label}</dt><dd className="detail-value">{value}</dd></div>)}</dl></section>
        {['advisor', 'coordinator'].includes(user.role) && student.studentType === 'Advising' && <SchedulingPreferencesPanel studentId={student.studentId} />}
      </>}
    </ResourceState>
  </section>;
}
