import { Badge } from './badge.jsx';
import { ResourceState } from './resource-state.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getStudentMandatoryCourses } from '../services/mandatory-course-service.js';

export default function MandatoryCoursesPanel({ studentId }) {
  const { data, status, error, retry } = useResource(getStudentMandatoryCourses, [studentId]);
  const courses = data?.courses ?? [];
  const totalCreditHours = courses.reduce((total, candidate) => total + candidate.course.creditHours, 0);
  return <section className="panel">
    <div className="panel-header"><h2>Mandatory courses</h2></div>
    <ResourceState status={status} error={error} onRetry={retry}>
      {data && (courses.length === 0 ? <p>This student has no failed or unattended courses.</p> : <>
        <div className="table-scroll" role="region" aria-label="Mandatory courses" tabIndex={0}>
          <table>
            <thead><tr><th>Code</th><th>Course</th><th>Credit hours</th><th>Status</th><th>Grade</th><th>Term</th><th>Planned semester</th></tr></thead>
            <tbody>{courses.map((candidate) => <tr key={candidate.course.id}>
              <td>{candidate.course.code}</td>
              <td>{candidate.course.name}</td>
              <td>{candidate.course.creditHours}</td>
              <td><Badge tone={candidate.reason === 'failed' ? 'warning' : 'info'}>{candidate.reason === 'failed' ? 'Failed' : 'Unattended'}</Badge></td>
              <td>{candidate.grade ?? '-'}</td>
              <td>{candidate.season} {candidate.academicYear}</td>
              <td>{candidate.plannedSemester ?? '-'}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <p className="schedule-total">Total credit hours <strong>{totalCreditHours}</strong></p>
      </>)}
    </ResourceState>
    <p className="muted">These courses are mandatory unless an approved removal applies. Course removals are not available yet.</p>
  </section>;
}
