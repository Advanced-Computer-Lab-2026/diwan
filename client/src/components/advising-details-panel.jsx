import { ResourceState } from './resource-state.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getAdvisingDetails } from '../services/advising-details-service.js';

const REASON_LABELS = {
  probation: 'Probation',
  failedCourses: 'Failed courses',
  unattendedCourses: 'Unattended courses',
  undeclaredMajor: 'Undeclared major',
  transfer: 'Transfer',
};

export default function AdvisingDetailsPanel({ studentId }) {
  const { data, status, error, retry } = useResource(getAdvisingDetails, [studentId]);
  const reasons = data?.advisingReasons?.length
    ? data.advisingReasons.map((reason) => REASON_LABELS[reason] ?? reason).join(', ')
    : 'Not available';
  const eligibility = data?.bachelorEligibility;

  return (
    <section className="panel">
      <div className="panel-header"><h2>Advising summary</h2></div>
      <ResourceState status={status} error={error} onRetry={retry}>
        {data && (
          <dl className="detail-grid">
            <div className="detail-item">
              <dt className="detail-label">Advising reasons</dt>
              <dd className="detail-value">{reasons}</dd>
            </div>
            <div className="detail-item">
              <dt className="detail-label">Credit-hour allowance</dt>
              <dd className="detail-value">{data.creditHours ?? 'Not available'}</dd>
            </div>
            <div className="detail-item">
              <dt className="detail-label">Schedule status</dt>
              <dd className="detail-value">{data.scheduleStatus ?? 'Not available'}</dd>
            </div>
            <div className="detail-item">
              <dt className="detail-label">Bachelor-project eligibility</dt>
              <dd className="detail-value">{eligibility
                ? (eligibility.eligible ? 'Eligible' : 'Not eligible')
                : 'Not available'}</dd>
            </div>
          </dl>
        )}
      </ResourceState>
    </section>
  );
}
