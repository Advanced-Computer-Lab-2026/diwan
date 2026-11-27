import { useParams, useSearchParams } from 'react-router-dom';
import { PageHeading } from '../components/page-heading.jsx';
import { useBackLink } from '../hooks/use-back-link.js';
import { ResourceState } from '../components/resource-state.jsx';
import SchedulingPreferencesPanel from '../components/scheduling-preferences-panel.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getStudentSchedulingPreferences } from '../services/scheduling-preference-service.js';
import { safeResultsUrl } from '../services/student-service.js';

export default function StudentSchedulingPreferencesPage() {
  const { studentId } = useParams();
  const [params] = useSearchParams();
  const returnTo = safeResultsUrl(params.get('returnTo'));
  const back = useBackLink(returnTo, 'Back to student results');
  const { data, status, error, retry } = useResource(getStudentSchedulingPreferences, [studentId, null]);
  return <section className="page-stack" aria-label="Student scheduling preferences">
    <PageHeading eyebrow="Workspace" title="Scheduling preferences"
      description="Read-only preferences submitted by this advising student."
      backTo={back.backTo} backLabel={back.backLabel} />
    <ResourceState status={status} error={error} onRetry={retry}>
      {data && <><section className="panel"><p className="eyebrow">Student {data.student.studentId}</p><h2>{data.student.fullName}</h2></section>
        <SchedulingPreferencesPanel studentId={studentId} />
      </>}
    </ResourceState>
  </section>;
}
