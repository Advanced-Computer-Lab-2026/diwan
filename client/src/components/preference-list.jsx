const preferenceText = {
  preferred_day: (entry) => `Preferred day: ${entry.day}`,
  avoided_day: (entry) => `Avoided day: ${entry.day}`,
  day_off: (entry) => `Day off: ${entry.day}`,
  preferred_time: (entry) => `Preferred time: ${entry.startTime}–${entry.endTime}`,
  avoided_time: (entry) => `Avoided time: ${entry.startTime}–${entry.endTime}`,
  preferred_group: (entry) => `Preferred group: ${entry.group}`,
};

export function formatPreference(entry) {
  return preferenceText[entry.kind]?.(entry) || entry.kind;
}

export function PreferenceList({ entries = [], emptyMessage = 'No preferences submitted.' }) {
  if (entries.length === 0) return <p className="muted">{emptyMessage}</p>;

  return (
    <ol className="preference-list">
      {entries.map((entry, index) => (
        <li key={`${entry.kind}-${index}`} className="preference-list-item">
          <strong>Priority {index + 1}</strong>
          <span>{formatPreference(entry)}</span>
        </li>
      ))}
    </ol>
  );
}
