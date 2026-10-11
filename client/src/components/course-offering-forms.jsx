import { useId } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { MAJORS, SLOT_DAYS, SLOT_TYPES } from '../services/course-offering-service.js';

const SEMESTERS = Array.from({ length: 10 }, (_, index) => index + 1);

export const emptyGroup = () => ({ major: 'CS', semester: 1 });
export const emptySession = () => ({ day: 'Saturday', startTime: '08:15', endTime: '09:45', room: '' });
export const emptySlot = () => ({ type: 'Lecture', groupNumber: 1, lectureGroup: '', maxCapacity: 25, sessions: [emptySession()] });

// Turns a saved slot into form values (inputs can't hold null, so a missing lecture group is '')
export const toSlotForm = (slot) => ({
  type: slot.type,
  groupNumber: slot.groupNumber,
  lectureGroup: slot.lectureGroup ?? '',
  maxCapacity: slot.maxCapacity,
  sessions: slot.sessions.map(({ day, startTime, endTime, room }) => ({ day, startTime, endTime, room })),
});

export const formatTerm = (term) => (term ? `${term.season} ${term.academicYear}` : 'Unknown term');
export const formatGroups = (groups) => groups.map((group) => `${group.major} semester ${group.semester}`).join(', ');

// Shows a request error the way the server sends it: a message plus an optional list of reasons.
export function RequestError({ error }) {
  if (!error) return null;
  return (
    <div className="form-error" role="alert">
      <p>{error.message}</p>
      {error.errors?.length > 0 && <ul className="offering-error-list">{error.errors.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
    </div>
  );
}

export function InstructorPicker({ instructors, value, onChange, disabled }) {
  function toggle(instructorId) {
    onChange(value.includes(instructorId) ? value.filter((id) => id !== instructorId) : [...value, instructorId]);
  }
  return (
    <fieldset className="offering-fieldset" disabled={disabled}>
      <legend>Instructors</legend>
      <div className="offering-checks">
        {instructors.map((instructor) => (
          <label className="offering-check" key={instructor._id}>
            <input type="checkbox" checked={value.includes(instructor._id)} onChange={() => toggle(instructor._id)} />
            {instructor.fullName}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function EligibleGroupsEditor({ value, onChange, disabled }) {
  const id = useId();
  const update = (index, field, fieldValue) =>
    onChange(value.map((group, position) => (position === index ? { ...group, [field]: fieldValue } : group)));
  return (
    <fieldset className="offering-fieldset" disabled={disabled}>
      <legend>Eligible groups</legend>
      <div className="offering-rows">
        {value.map((group, index) => (
          <div className="offering-row offering-group-row" key={index}>
            <div>
              <label htmlFor={`${id}-major-${index}`}>Major</label>
              <select id={`${id}-major-${index}`} value={group.major} onChange={(event) => update(index, 'major', event.target.value)}>
                {MAJORS.map((major) => <option key={major} value={major}>{major}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor={`${id}-semester-${index}`}>Semester</label>
              <select id={`${id}-semester-${index}`} value={group.semester} onChange={(event) => update(index, 'semester', Number(event.target.value))}>
                {SEMESTERS.map((semester) => <option key={semester} value={semester}>Semester {semester}</option>)}
              </select>
            </div>
            <button
              type="button"
              className="icon-button offering-remove"
              aria-label={`Remove group ${index + 1}`}
              title="Remove group"
              disabled={value.length === 1}
              onClick={() => onChange(value.filter((_, position) => position !== index))}
            >
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="button button-quiet offering-add" onClick={() => onChange([...value, emptyGroup()])}>
        <Plus size={15} aria-hidden="true" />Add group
      </button>
    </fieldset>
  );
}

// One lecture, tutorial or lab group: type, group number, the lecture group it belongs to,
// capacity, and its weekly sessions (2 hours = 1 session, so a group can meet more than once).
export function SlotFields({ value, onChange, disabled, onRemove, label = 'Slot' }) {
  const id = useId();
  const update = (field, fieldValue) => onChange({ ...value, [field]: fieldValue });
  const updateSession = (index, field, fieldValue) =>
    update('sessions', value.sessions.map((session, position) => (position === index ? { ...session, [field]: fieldValue } : session)));
  return (
    <fieldset className="offering-fieldset offering-slot" disabled={disabled}>
      <legend className="sr-only">{label}</legend>
      <div className="offering-row offering-slot-row">
        <div>
          <label htmlFor={`${id}-type`}>Type</label>
          <select id={`${id}-type`} value={value.type} onChange={(event) => update('type', event.target.value)}>
            {SLOT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-group`}>Group</label>
          <input id={`${id}-group`} type="number" min="1" value={value.groupNumber} onChange={(event) => update('groupNumber', event.target.value)} />
        </div>
        {value.type !== 'Lecture' ? (
          <div>
            <label htmlFor={`${id}-lecture-group`}>Lecture group</label>
            <input
              id={`${id}-lecture-group`}
              type="number"
              min="1"
              value={value.lectureGroup}
              placeholder="None"
              title="The lecture group this group belongs to. Leave empty for courses without lectures."
              onChange={(event) => update('lectureGroup', event.target.value)}
            />
          </div>
        ) : <div aria-hidden="true" />}
        <div>
          <label htmlFor={`${id}-capacity`}>Capacity</label>
          <input id={`${id}-capacity`} type="number" min="1" value={value.maxCapacity} onChange={(event) => update('maxCapacity', event.target.value)} />
        </div>
        {onRemove && (
          <button type="button" className="icon-button offering-remove" aria-label={`Remove ${label.toLowerCase()}`} title="Remove slot" onClick={onRemove}>
            <Trash2 size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="offering-rows offering-sessions">
        {value.sessions.map((session, index) => (
          <div className="offering-row offering-session-row" key={index}>
            <div>
              <label htmlFor={`${id}-day-${index}`}>Day</label>
              <select id={`${id}-day-${index}`} value={session.day} onChange={(event) => updateSession(index, 'day', event.target.value)}>
                {SLOT_DAYS.map((day) => <option key={day} value={day}>{day}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor={`${id}-start-${index}`}>Starts</label>
              <input id={`${id}-start-${index}`} type="time" value={session.startTime} onChange={(event) => updateSession(index, 'startTime', event.target.value)} />
            </div>
            <div>
              <label htmlFor={`${id}-end-${index}`}>Ends</label>
              <input id={`${id}-end-${index}`} type="time" value={session.endTime} onChange={(event) => updateSession(index, 'endTime', event.target.value)} />
            </div>
            <div>
              <label htmlFor={`${id}-room-${index}`}>Room</label>
              <input id={`${id}-room-${index}`} value={session.room} placeholder="e.g. C7.02" onChange={(event) => updateSession(index, 'room', event.target.value)} />
            </div>
            <button
              type="button"
              className="icon-button offering-remove"
              aria-label={`Remove session ${index + 1}`}
              title="Remove session"
              disabled={value.sessions.length === 1}
              onClick={() => update('sessions', value.sessions.filter((_, position) => position !== index))}
            >
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="button button-quiet offering-add" onClick={() => update('sessions', [...value.sessions, emptySession()])}>
        <Plus size={15} aria-hidden="true" />Add session
      </button>
    </fieldset>
  );
}

// Turns form values into the numbers the API expects.
// A lecture never belongs to a lecture group, and an empty lecture group means "none".
export const toSlotBody = (slot) => ({
  type: slot.type,
  groupNumber: Number(slot.groupNumber),
  lectureGroup: slot.type === 'Lecture' || slot.lectureGroup === '' ? null : Number(slot.lectureGroup),
  maxCapacity: Number(slot.maxCapacity),
  sessions: slot.sessions.map((session) => ({ ...session, room: session.room.trim() })),
});
