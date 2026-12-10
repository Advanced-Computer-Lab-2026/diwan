import { useId } from 'react';
import { idOf } from './course-offering-forms.jsx';

// Sprint 3: who teaches this one group. A lecture group gets its lecturer, a tutorial or lab
// group its TA. Nobody ticked means students see the offering's instructors.
export function GroupInstructorPicker({ type, instructors, value = [], onChange, disabled, errors = {} }) {
  const id = useId();
  const role = type === 'Lecture' ? 'lecturer' : 'TA';
  const missing = value.filter((selected) => !instructors.some((instructor) => idOf(instructor) === selected));
  return (
    <fieldset className="offering-fieldset" disabled={disabled} aria-describedby={`${id}-hint${errors.instructorIds ? ` ${id}-error` : ''}`}>
      <legend>Taught by (optional)</legend>
      <p className="muted" id={`${id}-hint`}>Tick this group&apos;s {role}. Students see their email and office in their schedule. Leave it empty to show the offering&apos;s instructors instead.</p>
      <div className="offering-checks">
        {[...instructors, ...missing.map((_id) => ({ _id, fullName: `Unavailable instructor (${_id})` }))].map((instructor) => (
          <label className="offering-check" key={idOf(instructor)}>
            <input type="checkbox" checked={value.includes(idOf(instructor))} aria-invalid={Boolean(errors.instructorIds)} onChange={() => onChange(value.includes(idOf(instructor)) ? value.filter((selected) => selected !== idOf(instructor)) : [...value, idOf(instructor)])} />
            {instructor.fullName}
          </label>
        ))}
      </div>
      {!instructors.length && <p className="muted">No instructors are available. Add one on the Instructors page.</p>}
      {errors.instructorIds && <p className="offering-field-error" id={`${id}-error`}>{errors.instructorIds}</p>}
    </fieldset>
  );
}
