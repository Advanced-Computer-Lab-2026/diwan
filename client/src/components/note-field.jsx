import '../styles/note-field.css';

const NOTE_LIMIT = 500;

export function NoteField({ id, label, value, onChange, placeholder, hint, required = false, disabled = false, heading = false }) {
  const fieldLabel = <label htmlFor={id}>{label}</label>;

  return (
    <div className="note-field">
      <div className="note-field-header">
        {heading ? <h2>{fieldLabel}</h2> : fieldLabel}
        <span className="note-field-count" id={`${id}-count`}>
          {value.length} / {NOTE_LIMIT} characters
        </span>
      </div>
      <textarea
        id={id}
        rows={3}
        maxLength={NOTE_LIMIT}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        aria-describedby={hint ? `${id}-hint ${id}-count` : `${id}-count`}
      />
      {hint && <p id={`${id}-hint`} className="note-field-hint">{hint}</p>}
    </div>
  );
}
