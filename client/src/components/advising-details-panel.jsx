import { ResourceState } from './resource-state.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getAdvisingDetails } from '../services/advising-details-service.js';
import { formatAdvisingReasons } from '../utils/format.js';
import '../styles/advising-details.css';

// Req 59: advising reasons, the system-calculated allowance, the derived schedule status and
// bachelor-project eligibility, each with the reason behind it
export default function AdvisingDetailsPanel({ studentId }) {
  const { data, status, error, retry } = useResource(getAdvisingDetails, [studentId]);
  const reasons = data?.advisingReasons?.length ? formatAdvisingReasons(data.advisingReasons) : 'Not available';
  const eligibility = data?.bachelorEligibility;
  const onProbation = data?.student?.academicStanding === 'Probation';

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
              <dd className="detail-value">
                {data.creditHours == null ? 'Not available' : `${data.creditHours} credit hours`}
                {onProbation && data.creditHours != null && (
                  <span className="muted advising-details-note">Probation: 25% fewer hours than the standard allowance, and no increase</span>
                )}
              </dd>
            </div>
            <div className="detail-item">
              <dt className="detail-label">Schedule status</dt>
              <dd className="detail-value">
                {data.scheduleStatus ?? 'Not available'}
                {/* The term being advised, which can differ from the term that is running */}
                {data.scheduleTerm && <span className="muted advising-details-note">{data.scheduleTerm.season} {data.scheduleTerm.academicYear} schedule</span>}
              </dd>
            </div>
            <div className="detail-item">
              <dt className="detail-label">Bachelor-project eligibility</dt>
              <dd className="detail-value">
                {eligibility ? (eligibility.eligible ? 'Eligible' : 'Not eligible') : 'Not available'}
                {eligibility && !eligibility.eligible && eligibility.reasons?.length > 0 && (
                  <ul className="muted advising-details-note">
                    {eligibility.reasons.map((reason) => <li key={reason}>{reason}</li>)}
                  </ul>
                )}
              </dd>
            </div>
          </dl>
        )}
      </ResourceState>
    </section>
  );
}
