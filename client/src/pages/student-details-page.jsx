import { Link, useParams, useSearchParams } from 'react-router-dom';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { advisorLabel, cairoTimestamp, getStudent, safeResultsUrl, withResultsUrl } from '../services/student-service.js';
import { getStudentSchedulingPreferences } from '../services/scheduling-preference-service.js';

const preferenceLabels = {
  preferredDays: 'Preferred days', avoidedDays: 'Avoided days', daysOff: 'Days off',
  preferredTimes: 'Preferred times', avoidedTimes: 'Avoided times', preferredGroups: 'Preferred groups',
};

function preferenceValue(category, preferences) {
  return preferences[category].map((value) => typeof value === 'string' ? value : `${value.start}-${value.end}`).join(', ');
}

function SchedulingPreferencesPanel({ studentId }) {
  const { data, status, error, retry } = useResource(getStudentSchedulingPreferences, [studentId]);
  const preferences = data?.preferences;
  const isEmpty = preferences && preferences.priorityOrder.length === 0 && !preferences.note;
  return <section className="panel">
    <div className="panel-header"><h2>Scheduling preferences</h2></div>
    <ResourceState status={status} error={error} onRetry={retry}>
      {data && (isEmpty ? <p>This student has not submitted preferences. A schedule can still be created.</p> : <div className="preference-readonly">
        <p className="muted">Last updated: {cairoTimestamp(preferences.updatedAt)}</p>
        <dl className="detail-grid">{preferences.priorityOrder.map((category, index) => <div className="detail-item" key={category}><dt className="detail-label">{index + 1}. {preferenceLabels[category]}</dt><dd className="detail-value">{preferenceValue(category, preferences)}</dd></div>)}
          {preferences.note && <div className="detail-item"><dt className="detail-label">Note</dt><dd className="detail-value">{preferences.note}</dd></div>}
        </dl>
      </div>)}
    </ResourceState>
  </section>;
}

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
