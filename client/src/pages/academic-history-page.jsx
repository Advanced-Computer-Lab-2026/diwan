import { Link, useParams, useSearchParams } from 'react-router-dom';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getAcademicTarget, safeResultsUrl, withResultsUrl } from '../services/student-service.js';

export default function AcademicHistoryPage({ transcript = false }) {
  const { user } = useAuth();
  const { studentId } = useParams();
  const [params] = useSearchParams();
  const returnTo = safeResultsUrl(params.get('returnTo'));
  const { data, status, error, retry } = useResource(getAcademicTarget, [studentId]);
  const base = `/academic-history/${encodeURIComponent(studentId)}`;
  const staff = ['advisor', 'coordinator'].includes(user.role);
  return <section className="page-stack" aria-label={transcript ? 'Student transcript' : 'Student academic history'}>
    <PageHeading eyebrow="Academic record" title={transcript ? 'Transcript' : 'Academic history'}
      description="Academic records will appear here when an academic data service is connected."
      backTo={transcript ? withResultsUrl(base, returnTo) : staff ? returnTo : '/'}
      backLabel={transcript ? 'Back to academic history' : staff ? 'Back to student results' : 'Back to overview'}
      actions={!transcript && data ? <><Link className="button button-primary" to={withResultsUrl(`${base}/transcript`, returnTo)}>View transcript</Link>{staff && <><Link className="button button-secondary" to={withResultsUrl(`/scheduling-preferences/${encodeURIComponent(studentId)}`, returnTo)}>Scheduling preferences</Link><Link className="button button-secondary" to={withResultsUrl(`/mandatory-courses/${encodeURIComponent(studentId)}`, returnTo)}>Mandatory courses</Link></>}</> : null} />
    <ResourceState status={status} error={error} onRetry={retry}>
      {data && <>
        <section className="panel"><p className="eyebrow">Student {data.student.studentId}</p><h2>{data.student.fullName}</h2><p className="muted">{data.student.email}</p></section>
        <ResourceState status="success" empty emptyTitle="Academic data is not available" emptyDescription="No academic data service is connected. Course records, grades and transcript downloads are not available." />
        {transcript && staff && <Link className="inline-link" to={returnTo}>Back to student results</Link>}
      </>}
    </ResourceState>
  </section>;
}
