import { useId } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { MAJORS, SLOT_DAYS, SLOT_TYPES } from '../services/course-offering-service.js';

const SEMESTERS = Array.from({ length: 10 }, (_, index) => index + 1);

export const emptyGroup = () => ({ major: 'CS', semester: 1 });
export const emptySlot = () => ({ type: 'Lecture', groupNumber: 1, day: 'Saturday', startTime: '08:15', endTime: '09:45', room: '', maxCapacity: 25 });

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

// One lecture, tutorial or lab: type, group number, day, times, room and capacity.
export function SlotFields({ value, onChange, disabled, onRemove, label = 'Slot' }) {
  const id = useId();
  const update = (field, fieldValue) => onChange({ ...value, [field]: fieldValue });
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
        <div>
          <label htmlFor={`${id}-day`}>Day</label>
          <select id={`${id}-day`} value={value.day} onChange={(event) => update('day', event.target.value)}>
            {SLOT_DAYS.map((day) => <option key={day} value={day}>{day}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-start`}>Starts</label>
          <input id={`${id}-start`} type="time" value={value.startTime} onChange={(event) => update('startTime', event.target.value)} />
        </div>
        <div>
          <label htmlFor={`${id}-end`}>Ends</label>
          <input id={`${id}-end`} type="time" value={value.endTime} onChange={(event) => update('endTime', event.target.value)} />
        </div>
        <div>
          <label htmlFor={`${id}-room`}>Room</label>
          <input id={`${id}-room`} value={value.room} placeholder="e.g. C7.02" onChange={(event) => update('room', event.target.value)} />
        </div>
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
    </fieldset>
  );
}

// Turns form values into the numbers the API expects.
export const toSlotBody = (slot) => ({ ...slot, groupNumber: Number(slot.groupNumber), maxCapacity: Number(slot.maxCapacity), room: slot.room.trim() });
