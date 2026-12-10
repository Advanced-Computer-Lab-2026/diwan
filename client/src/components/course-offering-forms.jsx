import { useId } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { SlotTimePicker } from './slot-time-picker.jsx';
import { CUSTOM_SLOT, slotChoiceFor } from '../config/guc-slots.js';
import { MAJORS, SLOT_DAYS, SLOT_TYPES } from '../services/course-offering-service.js';

const SEMESTERS = Array.from({ length: 10 }, (_, index) => index + 1);
// Sprint 1 feedback: one full weekly schedule replaces the separate Lectures, Tutorials and Labs tabs
export const OFFERING_TABS = ['overview', 'schedule'];
const LEGACY_SCHEDULE_TABS = ['lectures', 'tutorials', 'labs'];
export const offeringTab = (value) => (LEGACY_SCHEDULE_TABS.includes(value) ? 'schedule' : OFFERING_TABS.includes(value) ? value : 'overview');
export const idOf = (record) => typeof record === 'string' ? record : record?._id ?? record?.id ?? '';
export const emptyGroup = () => ({ major: '', semester: '' });
export const emptySession = () => ({ day: 'Saturday', startTime: '', endTime: '', room: '' });
export const emptySlot = (type, slots = []) => ({
  type, groupNumber: Math.max(0, ...slots.filter((slot) => slot.type === type).map((slot) => Number(slot.groupNumber))) + 1,
  lectureGroup: '', maxCapacity: '', sessions: [emptySession()],
});
export const toSlotForm = (slot) => ({
  type: slot.type, groupNumber: slot.groupNumber, lectureGroup: slot.lectureGroup ?? '', maxCapacity: slot.maxCapacity,
  sessions: slot.sessions.map(({ day, startTime, endTime, room }) => ({ day, startTime, endTime, room })),
  // Sprint 3: the group's own lecturer or TA, when one was set
  ...(Array.isArray(slot.instructorIds) ? { instructorIds: slot.instructorIds.map(idOf) } : {}),
});
export const toSlotBody = (slot) => ({
  type: slot.type, groupNumber: Number(slot.groupNumber),
  lectureGroup: slot.type === 'Lecture' || slot.lectureGroup === '' ? null : Number(slot.lectureGroup),
  maxCapacity: Number(slot.maxCapacity),
  sessions: slot.sessions.map(({ day, startTime, endTime, room }) => ({ day, startTime, endTime, room: room.trim() })),
  // Sprint 3: sent only once the form has a "Taught by" choice
  ...(Array.isArray(slot.instructorIds) ? { instructorIds: slot.instructorIds } : {}),
});
export const formatTerm = (term) => term?.season ? `${term.season} ${term.academicYear}` : idOf(term) || 'Unknown term';
export const formatGroups = (groups = []) => groups.length ? groups.map((group) => `${group.major} semester ${group.semester}`).join(', ') : 'None selected';
export const courseFor = (offering, setup) => ({
  ...setup?.courses?.find((course) => idOf(course) === idOf(offering.courseId)),
  ...(typeof offering.courseId === 'object' ? offering.courseId : { _id: offering.courseId }),
});
export const tabForType = (type) => (SLOT_TYPES.includes(type) ? 'schedule' : 'overview');

// Only local list URLs are valid return destinations; discard unrelated query parameters.
export function offeringListPath(value, termId = '') {
  const fallback = `/course-offerings${termId ? `?term=${encodeURIComponent(termId)}` : ''}`;
  if (!value || value.includes('\\') || [...value].some((character) => character.charCodeAt(0) <= 32)) return fallback;
  try {
    const url = new URL(value, 'https://diwan.local');
    if (!value.startsWith('/course-offerings') || url.origin !== 'https://diwan.local' || url.pathname !== '/course-offerings') return fallback;
    const params = new URLSearchParams();
    for (const key of ['term', 'search', 'status', 'major']) {
      if (url.searchParams.get(key)) params.set(key, url.searchParams.get(key));
    }
    return `/course-offerings${params.size ? `?${params}` : ''}`;
  } catch { return fallback; }
}

export function offeringDetailPath(offeringId, returnTo, tab = 'overview') {
  const params = new URLSearchParams({ tab: offeringTab(tab), returnTo: offeringListPath(returnTo) });
  return `/course-offerings/${encodeURIComponent(offeringId)}?${params}`;
}

export function fieldErrorsFrom(error) {
  const errors = {};
  for (const detail of Array.isArray(error?.details) ? error.details : []) {
    if (detail?.path && detail.message) errors[String(detail.path).replace(/^slots\.\d+\./, '')] = detail.message;
  }
  return errors;
}

export function RequestError({ error, role = 'alert' }) {
  if (!error) return null;
  const reasons = [...new Set([
    ...(Array.isArray(error.errors) ? error.errors : []).map((reason) => typeof reason === 'string' ? reason : reason?.message).filter(Boolean),
    ...(Array.isArray(error.details) ? error.details : []).map((detail) => detail?.message).filter(Boolean),
  ])];
  return <div className="form-error" role={role}><p>{error.message}</p>{reasons.length > 0 && <ul className="offering-error-list">{reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}</div>;
}

export function OfferingField({ id, label, error, children }) {
  return <div className="offering-field"><label htmlFor={id}>{label}</label>{children}{error && <p className="offering-field-error" id={`${id}-error`}>{error}</p>}</div>;
}

export const fieldProps = (id, error) => ({ id, 'aria-invalid': Boolean(error), 'aria-describedby': error ? `${id}-error` : undefined });

export function CoursePreview({ course }) {
  if (!course) return null;
  return (
    <section className="offering-course-preview" aria-label="Course details">
      <h3>{course.code || idOf(course)}{course.name ? ` / ${course.name}` : ''}</h3>
      <dl className="offering-hour-grid">
        {[['creditHours', 'Credit hours'], ['lectureHours', 'Lecture hours'], ['tutorialHours', 'Tutorial hours'], ['labHours', 'Lab hours']].map(([key, label]) => (
          <div key={key}><dt className="detail-label">{label}</dt><dd>{course[key] ?? 'Not provided'}</dd></div>
        ))}
      </dl>
      <p><span className="detail-label">Study plan: </span>{course.studyPlan?.length ? formatGroups(course.studyPlan) : 'Not provided'}</p>
      <p><span className="detail-label">Offering seasons: </span>{course.offeringSeasons?.join(', ') || 'Not provided'}</p>
    </section>
  );
}

export function publicationReadiness(offering, course = offering.courseId) {
  if (typeof offering.publicationReadiness?.ready === 'boolean') {
    return { ...offering.publicationReadiness, blockers: offering.publicationReadiness.blockers ?? [], checked: true };
  }
  const blockers = [];
  if (!offering.instructorIds?.length) blockers.push('Select at least one instructor.');
  if (!offering.eligibleGroups?.length) blockers.push('Select eligible groups.');
  if (!offering.slots?.length) blockers.push('Add teaching groups and their sessions.');
  const hasHours = ['lectureHours', 'tutorialHours', 'labHours'].every((key) => typeof course?.[key] === 'number');
  if (hasHours) {
    SLOT_TYPES.forEach((type) => {
      if (course[`${type.toLowerCase()}Hours`] > 0 && !offering.slots?.some((slot) => slot.type === type && slot.sessions?.length)) blockers.push(`Add at least one ${type.toLowerCase()} group with sessions (${course[`${type.toLowerCase()}Hours`]} course hours).`);
    });
  }
  // Presence checks are useful guidance, not a substitute for server readiness validation.
  return { ready: false, checked: false, blockers };
}

export function PublicationReadiness({ offering, course }) {
  const readiness = publicationReadiness(offering, course);
  return (
    <section className={`offering-readiness${readiness.blockers.length ? ' offering-readiness-blocked' : ''}`} aria-label="Publishing check">
      <h3>Publishing check: {readiness.checked ? readiness.ready ? 'Ready' : 'Blocked' : 'Not checked'}</h3>
      {!readiness.checked && <p className="muted">Everything is checked again when you publish. Anything missing is listed below.</p>}
      {readiness.blockers.length > 0 && <ul>{readiness.blockers.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
    </section>
  );
}

export function InstructorPicker({ instructors, value, onChange, disabled, errors = {} }) {
  const id = useId();
  const missing = value.filter((selected) => !instructors.some((instructor) => idOf(instructor) === selected));
  return (
    <fieldset className="offering-fieldset" disabled={disabled} aria-describedby={errors.instructorIds ? `${id}-error` : undefined}>
      <legend>Instructors</legend>
      <div className="offering-checks">
        {[...instructors, ...missing.map((_id) => ({ _id, fullName: `Unavailable instructor (${_id})` }))].map((instructor) => (
          <label className="offering-check" key={idOf(instructor)}>
            <input type="checkbox" checked={value.includes(idOf(instructor))} aria-invalid={Boolean(errors.instructorIds)} onChange={() => onChange(value.includes(idOf(instructor)) ? value.filter((selected) => selected !== idOf(instructor)) : [...value, idOf(instructor)])} />
            {instructor.fullName}
          </label>
        ))}
      </div>
      {!instructors.length && <p className="muted">No instructors are available. Add an instructor before saving an offering.</p>}
      {errors.instructorIds && <p className="offering-field-error" id={`${id}-error`}>{errors.instructorIds}</p>}
    </fieldset>
  );
}

export function EligibleGroupsEditor({ value, onChange, disabled, course, errors = {} }) {
  const id = useId();
  const update = (index, field, fieldValue) => onChange(value.map((group, position) => position === index ? { ...group, [field]: fieldValue } : group));
  return (
    <fieldset className="offering-fieldset" disabled={disabled}>
      <legend>Eligible groups</legend>
      <p className="muted">Defaults follow the course study plan. Adjust the major and semester if needed.</p>
      <div className="offering-rows">
        {value.map((group, index) => (
          <div className="offering-row offering-group-row" key={index}>
            <OfferingField id={`${id}-major-${index}`} label={`Major ${index + 1}`} error={errors[`eligibleGroups.${index}.major`]}>
              <select {...fieldProps(`${id}-major-${index}`, errors[`eligibleGroups.${index}.major`])} required value={group.major} onChange={(event) => update(index, 'major', event.target.value)}>
                <option value="">Choose major</option>{MAJORS.map((major) => <option key={major} value={major}>{major}</option>)}
              </select>
            </OfferingField>
            <OfferingField id={`${id}-semester-${index}`} label={`Semester ${index + 1}`} error={errors[`eligibleGroups.${index}.semester`]}>
              <select {...fieldProps(`${id}-semester-${index}`, errors[`eligibleGroups.${index}.semester`])} required value={group.semester} onChange={(event) => update(index, 'semester', Number(event.target.value))}>
                <option value="">Choose semester</option>{SEMESTERS.map((semester) => <option key={semester} value={semester}>Semester {semester}</option>)}
              </select>
            </OfferingField>
            <button type="button" className="icon-button offering-remove" aria-label={`Remove eligible group ${index + 1}`} onClick={() => onChange(value.filter((_, position) => position !== index))}><Trash2 size={16} aria-hidden="true" /></button>
          </div>
        ))}
      </div>
      {errors.eligibleGroups && <p className="offering-field-error">{errors.eligibleGroups}</p>}
      <div className="offering-actions">
        <button type="button" className="button button-quiet offering-add" onClick={() => onChange([...value, emptyGroup()])}><Plus size={15} aria-hidden="true" />Add eligible group</button>
        {course?.studyPlan?.length > 0 && <button type="button" className="button button-quiet offering-add" onClick={() => onChange(course.studyPlan.map(({ major, semester }) => ({ major, semester })))}>Use course study plan</button>}
      </div>
    </fieldset>
  );
}

export function SlotFields({ value, onChange, disabled, lectures = [], requiresParentLecture = false, assignedCount = 0, errors = {} }) {
  const id = useId();
  const update = (field, fieldValue) => onChange({ ...value, [field]: fieldValue });
  const updateSession = (index, field, fieldValue) => update('sessions', value.sessions.map((session, position) => position === index ? { ...session, [field]: fieldValue } : session));
  return (
    <>
      <fieldset className="offering-fieldset" disabled={disabled}>
        <legend>{value.type} group</legend>
        <div className="offering-form-grid">
          <OfferingField id={`${id}-group`} label={`${value.type} group number`} error={errors.groupNumber}>
            <input {...fieldProps(`${id}-group`, errors.groupNumber)} type="number" min="1" step="1" required value={value.groupNumber} onChange={(event) => update('groupNumber', event.target.value)} />
          </OfferingField>
          <OfferingField id={`${id}-capacity`} label="Maximum capacity" error={errors.maxCapacity}>
            <input {...fieldProps(`${id}-capacity`, errors.maxCapacity)} type="number" min={Math.max(1, assignedCount)} step="1" required value={value.maxCapacity} onChange={(event) => update('maxCapacity', event.target.value)} />
          </OfferingField>
          {value.type !== 'Lecture' && lectures.length > 0 && (
            <OfferingField id={`${id}-parent`} label={requiresParentLecture ? 'Parent lecture group (required)' : 'Parent lecture group (optional)'} error={errors.lectureGroup}>
              <select {...fieldProps(`${id}-parent`, errors.lectureGroup)} required={requiresParentLecture} value={value.lectureGroup} onChange={(event) => update('lectureGroup', event.target.value)}>
                <option value="">{requiresParentLecture ? 'Choose a lecture group' : 'No parent lecture group'}</option>
                {lectures.map((lecture) => <option key={idOf(lecture)} value={lecture.groupNumber}>Lecture group {lecture.groupNumber}</option>)}
              </select>
            </OfferingField>
          )}
        </div>
        {value.type !== 'Lecture' && !lectures.length && !requiresParentLecture && <p className="muted">No lecture groups exist. This {value.type.toLowerCase()} group can be saved without a parent lecture.</p>}
        <p className="muted">Assigned students: {assignedCount} (read-only). Capacity cannot be lower than the assigned count.</p>
      </fieldset>
      <fieldset className="offering-fieldset" disabled={disabled}>
        <legend>{value.type} sessions</legend>
        <p className="muted">Add each weekly meeting in a standard GUC slot, or choose Custom time for a different range. Rooms cannot overlap in the same term.</p>
        <div className="offering-rows offering-sessions">
          {value.sessions.map((session, index) => (
            <fieldset className="offering-session" key={index}>
              <legend>{value.type} session {index + 1}</legend>
              <div className={`offering-row offering-session-row${slotChoiceFor(session) === CUSTOM_SLOT ? ' offering-session-row-custom' : ''}`}>
                {['day', 'time', 'room'].map((field) => {
                  const inputId = `${id}-${field}-${index}`;
                  if (field === 'time') {
                    return <SlotTimePicker key={field} id={inputId} value={session} errors={{ startTime: errors[`sessions.${index}.startTime`], endTime: errors[`sessions.${index}.endTime`] }} onChange={(next) => update('sessions', value.sessions.map((current, position) => position === index ? next : current))} />;
                  }
                  const error = errors[`sessions.${index}.${field}`];
                  const props = { ...fieldProps(inputId, error), required: true, value: session[field], onChange: (event) => updateSession(index, field, event.target.value) };
                  return (
                    <OfferingField key={field} id={inputId} label={{ day: 'Day', room: 'Room' }[field]} error={error}>
                      {field === 'day' ? <select {...props}>{SLOT_DAYS.map((day) => <option key={day} value={day}>{day}</option>)}</select> : <input {...props} type="text" />}
                    </OfferingField>
                  );
                })}
                <button type="button" className="icon-button offering-remove" aria-label={`Remove ${value.type.toLowerCase()} session ${index + 1}`} disabled={value.sessions.length === 1} onClick={() => update('sessions', value.sessions.filter((_, position) => position !== index))}><Trash2 size={16} aria-hidden="true" /></button>
              </div>
              {errors[`sessions.${index}`] && <p className="offering-field-error">{errors[`sessions.${index}`]}</p>}
            </fieldset>
          ))}
        </div>
        {errors.sessions && <p className="offering-field-error">{errors.sessions}</p>}
        <button type="button" className="button button-quiet offering-add" onClick={() => update('sessions', [...value.sessions, emptySession()])}><Plus size={15} aria-hidden="true" />Add {value.type.toLowerCase()} session</button>
      </fieldset>
    </>
  );
}
