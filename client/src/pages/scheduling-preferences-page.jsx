import { ArrowDown, ArrowUp, GripVertical, Plus, Save, Trash2 } from 'lucide-react';
import { useLayoutEffect, useState } from 'react';
import { NoteField } from '../components/note-field.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { SlotTimePicker } from '../components/slot-time-picker.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { cairoTimestamp } from '../services/student-service.js';
import { getSchedulingPreferences, saveSchedulingPreferences } from '../services/scheduling-preference-service.js';
import '../styles/scheduling-preferences.css';

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const CATEGORY_LABELS = {
  preferredDays: 'Preferred days', avoidedDays: 'Avoided days', daysOff: 'Days off',
  preferredTimes: 'Preferred times', avoidedTimes: 'Avoided times', preferredGroups: 'Preferred groups',
};
const CATEGORY_ORDER = Object.keys(CATEGORY_LABELS);
const EMPTY_PREFERENCES = {
  preferredDays: [], avoidedDays: [], daysOff: [], preferredTimes: [], avoidedTimes: [],
  preferredGroups: [], priorityOrder: [], note: '',
};

function syncPriority(preferences) {
  const active = CATEGORY_ORDER.filter((category) => preferences[category].length > 0);
  return [...preferences.priorityOrder.filter((category) => active.includes(category)),
    ...active.filter((category) => !preferences.priorityOrder.includes(category))];
}

function updateCategory(preferences, category, value) {
  const next = { ...preferences, [category]: value };
  return { ...next, priorityOrder: syncPriority(next) };
}

function validatePreferences(preferences) {
  if (preferences.preferredDays.some((day) => preferences.avoidedDays.includes(day))) {
    return 'A day cannot be both preferred and avoided.';
  }
  if (preferences.daysOff.some((day) => preferences.preferredDays.includes(day))) {
    return 'A day cannot be both off and preferred.';
  }
  for (const key of ['preferredTimes', 'avoidedTimes']) {
    if (preferences[key].length > 10) return `${CATEGORY_LABELS[key]} can contain at most 10 ranges.`;
    if (preferences[key].some(({ start, end }) => !start || !end || start >= end)) {
      return `${CATEGORY_LABELS[key]}: choose a slot, or a custom time with a start before the end.`;
    }
  }
  if (preferences.preferredGroups.length > 20) return 'Preferred groups can contain at most 20 groups.';
  if (preferences.note.length > 500) return 'The note must be at most 500 characters.';
  return null;
}

function DaySection({ category, preferences, disabled, onChange }) {
  return <fieldset className="preference-section">
    <legend>{CATEGORY_LABELS[category]}</legend>
    <div className="preference-options">
      {DAYS.map((day) => <label className="preference-option" key={day}>
        <input type="checkbox" checked={preferences[category].includes(day)} disabled={disabled}
          onChange={(event) => onChange(category, event.target.checked
            ? [...preferences[category], day] : preferences[category].filter((value) => value !== day))} />
        {day}
      </label>)}
    </div>
  </fieldset>;
}

// Sprint 1 feedback: times use the standard GUC slots, with Custom for any other range
function TimeSection({ category, preferences, disabled, onChange }) {
  const addRange = () => onChange(category, [...preferences[category], { start: '', end: '' }]);
  const setRange = (index, { startTime, endTime, custom }) => onChange(category, preferences[category].map((item, itemIndex) =>
    itemIndex === index ? { start: startTime, end: endTime, custom } : item));
  return <fieldset className="preference-section">
    <legend>{CATEGORY_LABELS[category]}</legend>
    <div className="preference-list">
      {preferences[category].map((range, index) => <div className="preference-row preference-time-row" key={`${category}-${index}`}>
        <SlotTimePicker id={`${category}-${index}`} label={`${CATEGORY_LABELS[category]} ${index + 1}`} fieldClassName="preference-time-field" errorClassName="field-error"
          value={{ startTime: range.start, endTime: range.end, custom: range.custom }} disabled={disabled} onChange={(next) => setRange(index, next)} />
        <button type="button" className="icon-button" aria-label={`Remove ${CATEGORY_LABELS[category]} range ${index + 1}`} disabled={disabled}
          onClick={() => onChange(category, preferences[category].filter((_item, itemIndex) => itemIndex !== index))}><Trash2 size={16} aria-hidden="true" /></button>
      </div>)}
    </div>
    <button type="button" className="button button-secondary" disabled={disabled || preferences[category].length >= 10} onClick={addRange}>
      <Plus size={15} aria-hidden="true" />Add time slot
    </button>
  </fieldset>;
}

// The picker's Custom flag is only for the form; the server stores { start, end }
const toPreferenceBody = (preferences) => ({
  ...preferences,
  preferredTimes: preferences.preferredTimes.map(({ start, end }) => ({ start, end })),
  avoidedTimes: preferences.avoidedTimes.map(({ start, end }) => ({ start, end })),
});

export default function SchedulingPreferencesPage() {
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(getSchedulingPreferences);
  const [preferences, setPreferences] = useState(EMPTY_PREFERENCES);
  const [groupValue, setGroupValue] = useState('');
  const [formError, setFormError] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draggedPriority, setDraggedPriority] = useState(null);
  const [dropPriority, setDropPriority] = useState(null);

  // Populate the controls before the first edit can reach them.
  useLayoutEffect(() => {
    if (data?.preferences) setPreferences({ ...EMPTY_PREFERENCES, ...data.preferences });
  }, [data]);

  function changeCategory(category, value) {
    setSaved(false);
    setFormError('');
    setPreferences((current) => updateCategory(current, category, value));
  }

  function addGroup(event) {
    event.preventDefault();
    const group = Number(groupValue);
    if (!Number.isSafeInteger(group) || group < 1) {
      setFormError('Enter a group number of 1 or more.');
    } else if (preferences.preferredGroups.includes(group)) {
      setFormError('This group is already in your list.');
    } else if (preferences.preferredGroups.length >= 20) {
      setFormError('Preferred groups can contain at most 20 groups.');
    } else {
      changeCategory('preferredGroups', [...preferences.preferredGroups, group]);
      setGroupValue('');
    }
  }

  function movePriority(category, targetCategory) {
    if (category === targetCategory || !targetCategory || !data.canEdit || saving) return;
    setSaved(false);
    setPreferences((current) => {
      const order = [...current.priorityOrder];
      const index = order.indexOf(category);
      const target = order.indexOf(targetCategory);
      if (index < 0 || target < 0) return current;
      order.splice(index, 1);
      order.splice(target, 0, category);
      return { ...current, priorityOrder: order };
    });
  }

  function endPriorityDrag() {
    setDraggedPriority(null);
    setDropPriority(null);
  }

  async function save(event) {
    event.preventDefault();
    const validationError = validatePreferences(preferences);
    if (validationError) return setFormError(validationError);
    setSaving(true);
    setFormError('');
    setSaved(false);
    try {
      await saveSchedulingPreferences(user, toPreferenceBody(preferences));
      setSaved(true);
      retry();
    } catch (saveError) {
      setFormError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  return <section className="page-stack" aria-label="Scheduling preferences">
    <PageHeading eyebrow="Academic" title="Scheduling preferences"
      description="Tell your advisor what matters most when creating your schedule." />
    <ResourceState status={status} error={error} onRetry={retry}>
      {data && <form className="page-stack" onSubmit={save}>
        <section className="panel preference-notice">
          <p>Preferences are not guaranteed and cannot override mandatory courses, prerequisites, capacity, clashes or credit-hour limits.</p>
          <p className="muted">{data.term ? `Advising term: ${data.term.season} ${data.term.academicYear}` : 'No advising term is available.'}</p>
        </section>
        {!data.canEdit && <div className="form-error" role="status">The advising period is closed or unavailable. Your preferences are read-only.</div>}
        {(formError || saved) && <div className={formError ? 'form-error' : 'form-success'} role="status">{formError || 'Scheduling preferences saved.'}</div>}
        <section className="panel preference-grid">
          <DaySection category="preferredDays" preferences={preferences} disabled={!data.canEdit} onChange={changeCategory} />
          <DaySection category="avoidedDays" preferences={preferences} disabled={!data.canEdit} onChange={changeCategory} />
          <DaySection category="daysOff" preferences={preferences} disabled={!data.canEdit} onChange={changeCategory} />
          <TimeSection category="preferredTimes" preferences={preferences} disabled={!data.canEdit} onChange={changeCategory} />
          <TimeSection category="avoidedTimes" preferences={preferences} disabled={!data.canEdit} onChange={changeCategory} />
          <fieldset className="preference-section">
            <legend>{CATEGORY_LABELS.preferredGroups}</legend>
            <div className="preference-options">{preferences.preferredGroups.map((group) => <span className="preference-chip" key={group}>{group}
              <button type="button" aria-label={`Remove group ${group}`} disabled={!data.canEdit} onClick={() => changeCategory('preferredGroups', preferences.preferredGroups.filter((value) => value !== group))}><Trash2 size={13} /></button>
            </span>)}</div>
            <div className="preference-row">
              <label className="sr-only" htmlFor="preferred-group">Group number</label>
              <input id="preferred-group" type="number" min="1" step="1" value={groupValue} disabled={!data.canEdit} onChange={(event) => setGroupValue(event.target.value)} placeholder="Group number" />
              <button type="button" className="button button-secondary" disabled={!data.canEdit} onClick={addGroup}><Plus size={15} />Add group</button>
            </div>
          </fieldset>
        </section>
        <section className="panel">
          <div className="panel-header"><div><h2>Priority order</h2><p className="muted">{data.canEdit ? 'Drag a preference using its handle, or use the arrow buttons to move it.' : 'Preferences are listed from highest to lowest priority.'}</p></div></div>
          {preferences.priorityOrder.length === 0 ? <p className="muted">Add preferences to create a priority order.</p> : <ol className="priority-list">
            {preferences.priorityOrder.map((category, index) => <li key={category} className={dropPriority === category && draggedPriority !== category ? 'preference-priority-target' : undefined}
              onDragOver={(event) => {
                if (!draggedPriority || !data.canEdit || saving) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setDropPriority(category);
              }}
              onDrop={(event) => {
                if (!draggedPriority) return;
                event.preventDefault();
                movePriority(draggedPriority, category);
                endPriorityDrag();
              }}>
              {data.canEdit && <span className="preference-priority-handle" aria-hidden="true" draggable={!saving && preferences.priorityOrder.length > 1} onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', category);
                setDraggedPriority(category);
              }} onDragEnd={endPriorityDrag}><GripVertical size={16} /></span>}
              <span>{index + 1}. {CATEGORY_LABELS[category]}</span>
              <button type="button" className="icon-button" aria-label={`Move ${CATEGORY_LABELS[category]} up`} disabled={!data.canEdit || saving || index === 0} onClick={() => movePriority(category, preferences.priorityOrder[index - 1])}><ArrowUp size={16} aria-hidden="true" /></button>
              <button type="button" className="icon-button" aria-label={`Move ${CATEGORY_LABELS[category]} down`} disabled={!data.canEdit || saving || index === preferences.priorityOrder.length - 1} onClick={() => movePriority(category, preferences.priorityOrder[index + 1])}><ArrowDown size={16} aria-hidden="true" /></button>
            </li>)}
          </ol>}
        </section>
        <section className="panel">
          <NoteField
            id="preference-note"
            label="Note"
            placeholder="Add any scheduling details your advisor should consider."
            heading
            value={preferences.note}
            disabled={!data.canEdit}
            onChange={(event) => { setSaved(false); setPreferences((current) => ({ ...current, note: event.target.value })); }}
          />
        </section>
        <div className="preference-footer">
          <p className="muted">Last updated: {cairoTimestamp(data.preferences.updatedAt)}</p>
          <button type="submit" className="button button-primary" disabled={!data.canEdit || saving}><Save size={16} />{saving ? 'Saving...' : 'Save preferences'}</button>
        </div>
      </form>}
    </ResourceState>
  </section>;
}
