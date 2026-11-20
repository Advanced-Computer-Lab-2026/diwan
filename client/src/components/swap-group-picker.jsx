import { useState } from 'react';

// Req 34-35: find an eligible group by typing its numbers (Group 1 · Tutorial 8),
// so the student never scrolls through a long list of groups.
// groups: the eligible groups (each with lectureGroup and tutorialGroup)
// taken: ids already chosen, so the same group is not added twice
// onPick(group): called with the matching group
export function SwapGroupPicker({ id, label, actionLabel, groups, taken = [], onPick }) {
  const [lectureGroup, setLectureGroup] = useState('');
  const [tutorialGroup, setTutorialGroup] = useState('');
  const [error, setError] = useState('');

  function change(setter) {
    return (event) => {
      setter(event.target.value);
      setError('');
    };
  }

  function submit(event) {
    event.preventDefault();
    const name = `Group ${lectureGroup} · Tutorial ${tutorialGroup}`;
    const group = groups.find((item) =>
      item.lectureGroup === Number(lectureGroup) && item.tutorialGroup === Number(tutorialGroup));
    if (!group) {
      setError(`${name} is not a group you can swap into: it does not exist this term, or its courses differ from yours.`);
      return;
    }
    if (taken.includes(group.id)) {
      setError(`${name} is already in your choices.`);
      return;
    }
    onPick(group);
    setLectureGroup('');
    setTutorialGroup('');
  }

  return (
    <form className="swap-group-picker" aria-label={label} onSubmit={submit} noValidate>
      <div className="swap-group-picker-fields">
        <div className="swap-group-picker-field">
          <label htmlFor={`${id}-lecture`}>Group</label>
          <input
            id={`${id}-lecture`}
            type="number"
            inputMode="numeric"
            min="1"
            placeholder="e.g. 1"
            value={lectureGroup}
            onChange={change(setLectureGroup)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
          />
        </div>
        <div className="swap-group-picker-field">
          <label htmlFor={`${id}-tutorial`}>Tutorial</label>
          <input
            id={`${id}-tutorial`}
            type="number"
            inputMode="numeric"
            min="1"
            placeholder="e.g. 8"
            value={tutorialGroup}
            onChange={change(setTutorialGroup)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
          />
        </div>
        <button type="submit" className="button button-secondary" disabled={!lectureGroup || !tutorialGroup}>{actionLabel}</button>
      </div>
      {error && <p id={`${id}-error`} className="auth-field-error" role="alert">{error}</p>}
    </form>
  );
}
