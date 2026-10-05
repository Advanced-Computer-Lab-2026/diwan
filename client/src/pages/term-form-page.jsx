import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Save } from 'lucide-react';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { createTerm, getTerm, updateTerm } from '../services/term-service.js';
import '../styles/terms.css';

const SEASONS = ['Winter', 'Spring', 'Summer'];

const DATE_SECTIONS = [
  {
    legend: 'Term dates',
    fields: [
      { name: 'startDate', label: 'Term start' },
      { name: 'endDate', label: 'Term end' },
    ],
  },
  {
    legend: 'Teaching period',
    fields: [
      { name: 'teachingStartDate', label: 'Teaching start' },
      { name: 'teachingEndDate', label: 'Teaching end' },
    ],
  },
  {
    legend: 'Deadlines',
    hint: 'Deadlines are inclusive: actions are still allowed on the deadline day (Cairo time).',
    fields: [
      { name: 'advisingDeadline', label: 'Advising deadline' },
      { name: 'swapDeadline', label: 'Whole-schedule swap deadline' },
    ],
  },
];

const EMPTY_TERM = {
  academicYear: '',
  season: 'Winter',
  startDate: '',
  endDate: '',
  teachingStartDate: '',
  teachingEndDate: '',
  advisingDeadline: '',
  swapDeadline: '',
};

// The API returns "2026-09-12T00:00:00.000Z"; <input type="date"> needs "2026-09-12".
function toFormValues(term) {
  const values = { academicYear: term.academicYear, season: term.season };
  for (const { fields } of DATE_SECTIONS) {
    for (const { name } of fields) values[name] = term[name].slice(0, 10);
  }
  return values;
}

// The API reports field errors as details: [{ path, message }].
function toFieldErrors(details = []) {
  return Object.fromEntries(details.filter((detail) => detail.path).map((detail) => [detail.path, detail.message]));
}

function Field({ name, label, error, children }) {
  return (
    <div className="term-field">
      <label htmlFor={name}>{label}</label>
      {children}
      {error && <p className="term-field-error" id={`${name}-error`}>{error}</p>}
    </div>
  );
}

// Req 16 (create) and req 17 (edit): /admin/terms/new and /admin/terms/:termId/edit.
export function TermFormPage() {
  const { termId } = useParams();
  const isEditing = Boolean(termId);
  const navigate = useNavigate();

  const [load, setLoad] = useState({ status: isEditing ? 'loading' : 'ready', error: null });
  const [values, setValues] = useState(EMPTY_TERM);
  const [termName, setTermName] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadTerm = useCallback(async () => {
    setLoad({ status: 'loading', error: null });
    try {
      const { data } = await getTerm(termId);
      setValues(toFormValues(data));
      setTermName(data.name);
      setLoad({ status: 'ready', error: null });
    } catch (error) {
      // A malformed ID in the URL fails validation (400), which means the same as "not found" here.
      const notFound = error.status === 400 ? { status: 404, message: 'No academic term has this ID.' } : error;
      setLoad({ status: 'error', error: notFound });
    }
  }, [termId]);

  useEffect(() => {
    if (isEditing) loadTerm();
  }, [isEditing, loadTerm]);

  // Editing a field clears its old error, so stale messages don't stay on screen.
  function handleChange(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
    setFieldErrors(({ [name]: _cleared, ...rest }) => rest);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setFormError('');
    setFieldErrors({});
    try {
      const { data } = isEditing ? await updateTerm(termId, values) : await createTerm(values);
      navigate('/admin/terms', { state: { message: `${data.name} was ${isEditing ? 'updated' : 'created'}.` } });
    } catch (error) {
      const errors = toFieldErrors(error.details);
      setFieldErrors(errors);
      setFormError(Object.keys(errors).length > 0 ? 'Fix the highlighted fields and try again.' : error.message);
      setSubmitting(false);
    }
  }

  const inputProps = (name) => ({
    id: name,
    name,
    value: values[name],
    onChange: handleChange,
    'aria-invalid': Boolean(fieldErrors[name]),
    'aria-describedby': fieldErrors[name] ? `${name}-error` : undefined,
  });

  return (
    <div className="page-stack">
      <PageHeading
        backTo="/admin/terms"
        backLabel="Academic terms"
        eyebrow="Administration"
        title={isEditing ? `Edit ${termName || 'term'}` : 'New academic term'}
        description="Set when the term runs, when teaching happens, and the advising and swap deadlines."
      />

      <ResourceState status={load.status} error={load.error} onRetry={loadTerm}>
        <form className="panel term-form" onSubmit={handleSubmit} noValidate>
          {formError && <div className="form-error" role="alert">{formError}</div>}

          <fieldset>
            <legend>Term</legend>
            <div className="term-form-grid">
              <Field name="academicYear" label="Academic year" error={fieldErrors.academicYear}>
                <input {...inputProps('academicYear')} placeholder="2026/2027" autoComplete="off" />
              </Field>
              <Field name="season" label="Season" error={fieldErrors.season}>
                <select {...inputProps('season')}>
                  {SEASONS.map((season) => <option key={season} value={season}>{season}</option>)}
                </select>
              </Field>
            </div>
          </fieldset>

          {DATE_SECTIONS.map((section) => (
            <fieldset key={section.legend}>
              <legend>{section.legend}</legend>
              {section.hint && <p className="muted">{section.hint}</p>}
              <div className="term-form-grid">
                {section.fields.map(({ name, label }) => (
                  <Field key={name} name={name} label={label} error={fieldErrors[name]}>
                    <input type="date" {...inputProps(name)} />
                  </Field>
                ))}
              </div>
            </fieldset>
          ))}

          <div className="term-form-actions">
            <Link className="button button-secondary" to="/admin/terms">Cancel</Link>
            <button className="button button-primary" type="submit" disabled={submitting}>
              <Save size={16} aria-hidden="true" />
              {submitting ? 'Saving...' : isEditing ? 'Save changes' : 'Create term'}
            </button>
          </div>
        </form>
      </ResourceState>
    </div>
  );
}
