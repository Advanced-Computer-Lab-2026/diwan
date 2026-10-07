import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Save } from 'lucide-react';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { ApiSession } from '../components/api-session.jsx';
import { createTerm, getTerm, updateTerm } from '../services/term-service.js';
import '../styles/catalogue.css';

const SEASONS = ['Winter', 'Spring', 'Summer'];
const DATE_FIELDS = [
  { name: 'termStart', label: 'Term start' },
  { name: 'termEnd', label: 'Term end' },
  { name: 'teachingStart', label: 'Teaching start' },
  { name: 'teachingEnd', label: 'Teaching end' },
  { name: 'advisingDeadline', label: 'Advising deadline' },
  { name: 'swapDeadline', label: 'Whole-schedule swap deadline' },
];
const EMPTY_TERM = {
  academicYear: '',
  season: 'Winter',
  termStart: '',
  termEnd: '',
  teachingStart: '',
  teachingEnd: '',
  advisingDeadline: '',
  swapDeadline: '',
};

function toFormValues(term) {
  const values = { academicYear: term.academicYear, season: term.season };
  for (const { name } of DATE_FIELDS) values[name] = term[name].slice(0, 10);
  return values;
}

function toFieldErrors(details = []) {
  return Object.fromEntries(details.filter((detail) => detail.path).map((detail) => [detail.path, detail.message]));
}

function Field({ name, label, error, children }) {
  return <div className="term-field"><label htmlFor={name}>{label}</label>{children}{error && <p className="field-error" id={`${name}-error`}>{error}</p>}</div>;
}

function TermForm() {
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
      setLoad({ status: 'error', error: error.status === 400 ? { status: 404, message: 'No academic term has this ID.' } : error });
    }
  }, [termId]);

  useEffect(() => { if (isEditing) loadTerm(); }, [isEditing, loadTerm]);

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
      navigate('/terms', { state: { message: `${data.name} was ${isEditing ? 'updated' : 'created'}.` } });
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
      <PageHeading backTo="/terms" backLabel="Academic terms" eyebrow="Administration" title={isEditing ? `Edit ${termName || 'term'}` : 'New academic term'} description="Winter starts in the first year of the academic year. Spring and Summer start in the second. Terms cannot overlap." />
      <ResourceState status={load.status} error={load.error} onRetry={loadTerm}>
        <form className="panel course-form" onSubmit={handleSubmit} noValidate>
          {formError && <div className="form-error" role="alert">{formError}</div>}
          <div className="course-grid">
            <Field name="academicYear" label="Academic year" error={fieldErrors.academicYear}><input {...inputProps('academicYear')} placeholder="2026/2027" autoComplete="off" /></Field>
            <Field name="season" label="Season" error={fieldErrors.season}><select {...inputProps('season')}>{SEASONS.map((season) => <option key={season}>{season}</option>)}</select></Field>
            {DATE_FIELDS.map(({ name, label }) => (
              <Field key={name} name={name} label={label} error={fieldErrors[name]}><input type="date" {...inputProps(name)} /></Field>
            ))}
          </div>
          <div className="course-form-actions">
            <Link className="button button-secondary" to="/terms">Cancel</Link>
            <button className="button button-primary" type="submit" disabled={submitting}><Save size={16} aria-hidden="true" />{submitting ? 'Saving...' : isEditing ? 'Save changes' : 'Create term'}</button>
          </div>
        </form>
      </ResourceState>
    </div>
  );
}

export default function TermFormPage() {
  return <ApiSession>{(user) => (user.role === 'admin' ? <TermForm /> : <p className="form-error">Only an administrator can manage terms.</p>)}</ApiSession>;
}
