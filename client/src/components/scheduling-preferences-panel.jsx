import { useResource } from '../hooks/use-resource.js';
import { ResourceState } from './resource-state.jsx';
import { formatTimeRange } from '../config/guc-slots.js';
import { cairoTimestamp } from '../services/student-service.js';
import { getStudentSchedulingPreferences } from '../services/scheduling-preference-service.js';

const preferenceLabels = {
  preferredDays: 'Preferred days', avoidedDays: 'Avoided days', daysOff: 'Days off',
  preferredTimes: 'Preferred times', avoidedTimes: 'Avoided times', preferredGroups: 'Preferred groups',
};

function preferenceValue(category, preferences) {
  return preferences[category].map((value) => typeof value === 'string' || typeof value === 'number' ? value : formatTimeRange(value.start, value.end)).join(', ');
}

// termId (optional) shows the preferences for the term of the schedule on screen
export default function SchedulingPreferencesPanel({ studentId, termId = null }) {
  const { data, status, error, retry } = useResource(getStudentSchedulingPreferences, [studentId, termId]);
  const preferences = data?.preferences;
  const isEmpty = preferences && preferences.priorityOrder.length === 0 && !preferences.note;
  return <section className="panel">
    <div className="panel-header"><h2>Scheduling preferences</h2>{data?.term && <span className="muted">{data.term.season} {data.term.academicYear}</span>}</div>
    <ResourceState status={status} error={error} onRetry={retry}>
      {data && (isEmpty ? <p>This student has not submitted preferences. A schedule can still be created.</p> : <div className="preference-readonly">
        <p className="muted">Preferences are not guaranteed. Last updated: {cairoTimestamp(preferences.updatedAt)}</p>
        <dl className="detail-grid">{preferences.priorityOrder.map((category, index) => <div className="detail-item" key={category}><dt className="detail-label">{index + 1}. {preferenceLabels[category]}</dt><dd className="detail-value">{preferenceValue(category, preferences)}</dd></div>)}
          {preferences.note && <div className="detail-item"><dt className="detail-label">Note</dt><dd className="detail-value">{preferences.note}</dd></div>}
        </dl>
      </div>)}
    </ResourceState>
  </section>;
}
