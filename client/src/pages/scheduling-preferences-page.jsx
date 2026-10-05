import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../components/badge.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { PreferenceList, formatPreference } from '../components/preference-list.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { getMine, saveMine } from '../services/scheduling-preference-service.js';

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const KINDS = [
  { value: 'preferred_day', label: 'Preferred day' },
  { value: 'avoided_day', label: 'Avoided day' },
  { value: 'day_off', label: 'Day off' },
  { value: 'preferred_time', label: 'Preferred time' },
  { value: 'avoided_time', label: 'Avoided time' },
  { value: 'preferred_group', label: 'Preferred group' },
];
const DAY_KINDS = new Set(['preferred_day', 'avoided_day', 'day_off']);
const TIME_KINDS = new Set(['preferred_time', 'avoided_time']);
const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

const emptyEntry = () => ({ kind: 'preferred_day', day: 'Saturday', startTime: '', endTime: '', group: '' });
const formatDate = (value) => value
  ? new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
  : 'Not submitted yet';

function validatePreferences(entries, note) {
  const errors = [];
  if (entries.length > 20) errors.push('You can submit at most 20 preferences.');
  if (note.length > 500) errors.push('The note cannot exceed 500 characters.');

  entries.forEach((entry, index) => {
    const prefix = `Priority ${index + 1}`;
    if (DAY_KINDS.has(entry.kind) && !entry.day) errors.push(`${prefix} needs a day.`);
    if (TIME_KINDS.has(entry.kind)) {
      if (!TIME_PATTERN.test(entry.startTime)) errors.push(`${prefix} needs a valid start time.`);
      if (!TIME_PATTERN.test(entry.endTime)) errors.push(`${prefix} needs a valid end time.`);
      if (TIME_PATTERN.test(entry.startTime) && TIME_PATTERN.test(entry.endTime) && entry.startTime >= entry.endTime) {
        errors.push(`${prefix} must end after it starts.`);
      }
    }
    if (entry.kind === 'preferred_group' && !entry.group.trim()) errors.push(`${prefix} needs a group.`);
  });
  return errors;
}

function normalizeEntry(entry) {
  return {
    kind: entry.kind,
    ...(DAY_KINDS.has(entry.kind) ? { day: entry.day } : {}),
    ...(TIME_KINDS.has(entry.kind) ? { startTime: entry.startTime, endTime: entry.endTime } : {}),
    ...(entry.kind === 'preferred_group' ? { group: entry.group } : {}),
  };
}

export function SchedulingPreferencesPage() {
  const [state, setState] = useState({ status: 'loading', preference: null, error: null });
  const [entries, setEntries] = useState([]);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formErrors, setFormErrors] = useState([]);
  const [saveError, setSaveError] = useState(null);

  const loadPreferences = useCallback(async () => {
    setState((current) => ({ ...current, status: 'loading' }));
    try {
      const { data } = await getMine();
      setState({ status: 'ready', preference: data, error: null });
      setEntries(data.entries || []);
      setNote(data.note || '');
      setSaved(false);
      setFormErrors([]);
      setSaveError(null);
    } catch (error) {
      setState({ status: 'error', preference: null, error });
    }
  }, []);

  useEffect(() => {
    loadPreferences();
  }, [loadPreferences]);

  function updateEntry(index, field, value) {
    setEntries((current) => current.map((entry, entryIndex) => (
      entryIndex === index ? { ...entry, [field]: value } : entry
    )));
    setFormErrors([]);
    setSaveError(null);
    setSaved(false);
  }

  function changeKind(index, kind) {
    setEntries((current) => current.map((entry, entryIndex) => (
      entryIndex === index ? { ...emptyEntry(), kind } : entry
    )));
    setFormErrors([]);
    setSaveError(null);
    setSaved(false);
  }

  function moveEntry(index, offset) {
    const target = index + offset;
    if (target < 0 || target >= entries.length) return;
    setEntries((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setSaved(false);
    setSaveError(null);
  }

  async function handleSave(event) {
    event.preventDefault();
    setSaved(false);
    const errors = validatePreferences(entries, note);
    if (errors.length > 0) {
      setFormErrors(errors);
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      const { data } = await saveMine({ entries: entries.map(normalizeEntry), note: note.trim() || undefined });
      setState({ status: 'ready', preference: data, error: null });
      setEntries(data.entries || []);
      setNote(data.note || '');
      setSaved(true);
    } catch (error) {
      setSaveError(error);
    } finally {
      setSaving(false);
    }
  }

  const preference = state.preference;
  const canEdit = preference?.canEdit !== false;

  return (
    <div className="page-stack">
      <PageHeading
        eyebrow="Advising"
        title="Scheduling preferences"
        description="Rank the days, times and groups that would work best for your schedule."
      />
      <div className="notice">
        Preferences are not guaranteed and cannot override mandatory courses, prerequisites, capacity, timetable clashes or credit-hour limits.
      </div>
      <ResourceState status={state.status} error={state.error} onRetry={loadPreferences}>
        <section className="panel" aria-labelledby="preferences-heading">
          <div className="panel-header">
            <div>
              <h2 id="preferences-heading">Your ranked preferences</h2>
              <p className="muted">The first preference has the highest priority.</p>
            </div>
            {preference?.deadline && !canEdit && <Badge tone="warning">Editing closed</Badge>}
          </div>

          {preference?.deadline && !canEdit && (
            <div className="notice notice-warning" role="status">The scheduling preference deadline passed on {formatDate(preference.deadline)}. Your preferences are read-only.</div>
          )}
          {preference?.updatedAt && <p className="muted">Last updated {formatDate(preference.updatedAt)}</p>}
          {saved && <div className="notice" role="status">Preferences saved.</div>}

          {!canEdit ? (
            <PreferenceList entries={entries} emptyMessage="No preferences submitted." />
          ) : (
            <form onSubmit={handleSave}>
              {entries.length === 0 && <p className="muted" role="status">No preferences yet. Use Add preference to start.</p>}
              <ol className="preference-list preference-editor-list">
                {entries.map((entry, index) => (
                  <li key={index} className="preference-editor-item">
                    <div className="preference-editor-heading">
                      <strong>Priority {index + 1}</strong>
                      <div className="button-row">
                        <button className="button button-quiet" type="button" onClick={() => moveEntry(index, -1)} disabled={index === 0 || saving}>Move up</button>
                        <button className="button button-quiet" type="button" onClick={() => moveEntry(index, 1)} disabled={index === entries.length - 1 || saving}>Move down</button>
                        <button className="button button-quiet" type="button" onClick={() => { setEntries((current) => current.filter((_item, itemIndex) => itemIndex !== index)); setSaved(false); setSaveError(null); }} disabled={saving}>Remove</button>
                      </div>
                    </div>
                    <label>
                      Preference type
                      <select value={entry.kind} onChange={(event) => changeKind(index, event.target.value)} disabled={saving}>
                        {KINDS.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}
                      </select>
                    </label>
                    {DAY_KINDS.has(entry.kind) && (
                      <label>
                        Day
                        <select value={entry.day} onChange={(event) => updateEntry(index, 'day', event.target.value)} disabled={saving}>
                          <option value="">Choose a day</option>
                          {DAYS.map((day) => <option key={day} value={day}>{day}</option>)}
                        </select>
                      </label>
                    )}
                    {TIME_KINDS.has(entry.kind) && (
                      <div className="detail-grid">
                        <label>Start time<input type="time" value={entry.startTime} onChange={(event) => updateEntry(index, 'startTime', event.target.value)} disabled={saving} /></label>
                        <label>End time<input type="time" value={entry.endTime} onChange={(event) => updateEntry(index, 'endTime', event.target.value)} disabled={saving} /></label>
                      </div>
                    )}
                    {entry.kind === 'preferred_group' && (
                      <label>Group<input type="text" value={entry.group} onChange={(event) => updateEntry(index, 'group', event.target.value)} maxLength={50} disabled={saving} /></label>
                    )}
                    <p className="muted">Preview: {formatPreference(entry)}</p>
                  </li>
                ))}
              </ol>
              <button className="button button-secondary" type="button" onClick={() => { setEntries((current) => [...current, emptyEntry()]); setSaved(false); setSaveError(null); }} disabled={entries.length >= 20 || saving}>Add preference</button>

              <label>
                Note
                <textarea value={note} onChange={(event) => { setNote(event.target.value); setSaveError(null); setSaved(false); }} maxLength={500} rows={4} disabled={saving} />
                <span className="muted">{note.length}/500</span>
              </label>

              {formErrors.length > 0 && <div className="form-error" role="alert"><ul>{formErrors.map((error) => <li key={error}>{error}</li>)}</ul></div>}
              {saveError && <p className="form-error" role="alert">{saveError.message}</p>}
              <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save preferences'}</button>
            </form>
          )}
        </section>
      </ResourceState>
    </div>
  );
}
