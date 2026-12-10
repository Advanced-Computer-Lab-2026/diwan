import { useId } from 'react';
import { Star } from 'lucide-react';
import '../styles/advising-feedback.css';

const STARS = [1, 2, 3, 4, 5];
const LABELS = { 1: 'Poor', 2: 'Fair', 3: 'Good', 4: 'Very good', 5: 'Excellent' };

// Sprint 3: "4.3 / 5" with filled stars; a missing average reads "No ratings yet"
export function StarDisplay({ value, label }) {
  if (value == null) return <span className="muted">No ratings yet</span>;
  const rounded = Math.round(value);
  return (
    <span className="advising-feedback-stars" aria-label={label ?? `${value} out of 5 stars`} role="img">
      {STARS.map((star) => <Star key={star} size={15} aria-hidden="true" className={star <= rounded ? 'advising-feedback-star-on' : 'advising-feedback-star-off'} />)}
      <span className="advising-feedback-score" aria-hidden="true">{value} / 5</span>
    </span>
  );
}

// Sprint 3: pick 1 to 5 stars with the mouse or the arrow keys (a radio group)
export function StarInput({ value, onChange, disabled, legend = 'Your rating', error }) {
  const name = useId();
  return (
    <fieldset className="advising-feedback-star-input" disabled={disabled} aria-describedby={error ? `${name}-error` : undefined}>
      <legend>{legend}</legend>
      <div className="advising-feedback-star-options">
        {STARS.map((star) => (
          <label key={star} className="advising-feedback-star-option" title={LABELS[star]}>
            <input type="radio" name={name} value={star} checked={value === star} onChange={() => onChange(star)} aria-label={`${star} ${star === 1 ? 'star' : 'stars'}, ${LABELS[star]}`} />
            <Star size={22} aria-hidden="true" className={value && star <= value ? 'advising-feedback-star-on' : 'advising-feedback-star-off'} />
          </label>
        ))}
        <span className="advising-feedback-score" aria-live="polite">{value ? `${value} / 5, ${LABELS[value]}` : 'Not rated yet'}</span>
      </div>
      {error && <p className="field-error" id={`${name}-error`}>{error}</p>}
    </fieldset>
  );
}
