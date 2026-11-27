import { useParams, useSearchParams } from 'react-router-dom';
import BachelorProjectPanel from '../components/bachelor-project-panel.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { useBackLink } from '../hooks/use-back-link.js';
import { useResource } from '../hooks/use-resource.js';
import { getStudentBachelorProject } from '../services/bachelor-project-service.js';
import { safeResultsUrl, withResultsUrl } from '../services/student-service.js';

// Req 60: add the bachelor project to an eligible advising student's Winter or Spring schedule.
// Its own page, opened from the student's details (Student pages panel).
export default function StudentBachelorProjectPage() {
  const { studentId } = useParams();
  const [params] = useSearchParams();
  const returnTo = safeResultsUrl(params.get('returnTo'));
  const { data, status, error, retry } = useResource(getStudentBachelorProject, [studentId]);
  const back = useBackLink(withResultsUrl(`/students/${encodeURIComponent(studentId)}`, returnTo), 'Back to student details');
  const name = data?.student?.fullName;
  return (
    <section className="page-stack" aria-label="Student bachelor project">
      <PageHeading
        eyebrow="Advising system"
        title={name ? `Bachelor project for ${name}` : 'Bachelor project'}
        description="Add the bachelor project to an eligible student's Winter or Spring term. Up to four accompanying courses (two core, two humanities) follow the extra-hours approval and payment flow."
        backTo={back.backTo}
        backLabel={back.backLabel}
      />
      {/* A new student starts with fresh selection state */}
      <BachelorProjectPanel key={studentId} studentId={studentId} resource={data} status={status} error={error} retry={retry} />
    </section>
  );
}
