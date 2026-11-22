import { CUSTOM_SLOT, GUC_SLOTS, findGucSlot, formatGucSlot, slotChoiceFor } from '../config/guc-slots.js';

// One time picker for every form (sprint 1 feedback): a standard GUC slot, or Custom start and end times.
// value is { startTime, endTime, custom }; onChange receives the same shape.
// Renders sibling fields so the parent grid controls the layout.
export function SlotTimePicker({ id, value, onChange, errors = {}, label = 'Time slot', fieldClassName = 'offering-field', errorClassName = 'offering-field-error', disabled = false, required = true }) {
  const choice = slotChoiceFor(value);
  const isCustom = choice === CUSTOM_SLOT;

  function choose(next) {
    if (next === CUSTOM_SLOT) return onChange({ ...value, custom: true });
    const slot = findGucSlot(next);
    onChange({ ...value, custom: false, startTime: slot?.startTime ?? '', endTime: slot?.endTime ?? '' });
  }

  const slotError = !isCustom ? errors.startTime || errors.endTime : null;
  const describe = (fieldId, error) => ({ id: fieldId, 'aria-invalid': Boolean(error), 'aria-describedby': error ? `${fieldId}-error` : undefined });

  return (
    <>
      <div className={fieldClassName}>
        <label htmlFor={`${id}-slot`}>{label}</label>
        <select {...describe(`${id}-slot`, slotError)} value={choice} required={required} disabled={disabled} onChange={(event) => choose(event.target.value)}>
          <option value="">Choose a slot</option>
          {GUC_SLOTS.map((slot) => <option key={slot.number} value={slot.number}>{formatGucSlot(slot)}</option>)}
          <option value={CUSTOM_SLOT}>Custom time</option>
        </select>
        {slotError && <p className={errorClassName} id={`${id}-slot-error`}>{slotError}</p>}
      </div>
      {isCustom && ['startTime', 'endTime'].map((field) => {
        const fieldId = `${id}-${field}`;
        return (
          <div className={fieldClassName} key={field}>
            <label htmlFor={fieldId}>{field === 'startTime' ? 'Start time' : 'End time'}</label>
            <input {...describe(fieldId, errors[field])} type="time" required={required} disabled={disabled} value={value[field]} onChange={(event) => onChange({ ...value, custom: true, [field]: event.target.value })} />
            {errors[field] && <p className={errorClassName} id={`${fieldId}-error`}>{errors[field]}</p>}
          </div>
        );
      })}
    </>
  );
}

export default SlotTimePicker;
