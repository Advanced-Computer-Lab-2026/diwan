import { useParams, useSearchParams } from 'react-router-dom';
import { PageHeading } from '../components/page-heading.jsx';
import { useBackLink } from '../hooks/use-back-link.js';
import { ResourceState } from '../components/resource-state.jsx';
import MandatoryCoursesPanel from '../components/mandatory-courses-panel.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getStudentMandatoryCourses } from '../services/mandatory-course-service.js';
import { safeResultsUrl } from '../services/student-service.js';

export default function StudentMandatoryCoursesPage() {
  const { studentId } = useParams();
  const [params] = useSearchParams();
  const returnTo = safeResultsUrl(params.get('returnTo'));
  const back = useBackLink(returnTo, 'Back to student results');
  const { data, status, error, retry } = useResource(getStudentMandatoryCourses, [studentId]);
  return <section className="page-stack" aria-label="Student mandatory courses">
    <PageHeading eyebrow="Workspace" title="Mandatory courses"
      description="Failed and unattended courses that may require mandatory registration."
      backTo={back.backTo} backLabel={back.backLabel} />
    <ResourceState status={status} error={error} onRetry={retry}>
      {data && <><section className="panel"><p className="eyebrow">Student {data.student.studentId}</p><h2>{data.student.fullName}</h2></section>
        <MandatoryCoursesPanel studentId={studentId} />
      </>}
    </ResourceState>
  </section>;
}
