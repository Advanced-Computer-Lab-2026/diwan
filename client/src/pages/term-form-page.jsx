import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Save } from 'lucide-react';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { createTerm, getTerm, updateTerm } from '../services/term-service.js';
import UnsavedChangesGuard from '../components/unsaved-changes-guard.jsx';
import { groupTermErrors, TERM_DATE_FIELDS, TERM_DEPENDENT_FIELDS, TERM_SEASONS, validateTerm } from '../utils/term-validation.js';
import '../styles/catalogue.css';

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

// Term dates are Cairo calendar days, matching the server and the seeded terms.
const cairoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });

function toFormValues(term) {
  const values = { academicYear: term.academicYear, season: term.season };
  for (const { name } of TERM_DATE_FIELDS) values[name] = cairoDay.format(new Date(term[name]));
  return values;
}

function Field({ name, label, error, children }) {
  return <div className="term-field"><label htmlFor={name}>{label}</label>{children}{error?.length > 0 && <div className="field-error" id={`${name}-error`}>{error.map((message) => <p key={message}>{message}</p>)}</div>}</div>;
}

export default function TermFormPage() {
  const { termId } = useParams();
  const isEditing = Boolean(termId);
  const navigate = useNavigate();
  const [load, setLoad] = useState({ status: isEditing ? 'loading' : 'ready', error: null });
  const [values, setValues] = useState(EMPTY_TERM);
  const [initialValues, setInitialValues] = useState(EMPTY_TERM);
  const initializedId = useRef(null);
  const requestId = useRef(0);
  const [termName, setTermName] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [remoteErrors, setRemoteErrors] = useState(null);
  const [attempted, setAttempted] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadTerm = useCallback(async () => {
    const id = ++requestId.current;
    setLoad({ status: 'loading', error: null });
    try {
      const { data } = await getTerm(termId);
      if (id !== requestId.current) return;
      if (initializedId.current !== termId) {
        const initial = toFormValues(data);
        setValues(initial);
        setInitialValues(initial);
        initializedId.current = termId;
        setFieldErrors({}); setRemoteErrors(null); setAttempted(false); setSaved(false);
      }
      setTermName(data.name);
      setLoad({ status: 'ready', error: null });
    } catch (error) {
      if (id !== requestId.current) return;
      setLoad({ status: 'error', error: error.status === 400 ? { status: 404, message: 'No academic term has this ID.' } : error });
    }
  }, [termId]);

  useEffect(() => {
    if (isEditing) loadTerm();
    else if (initializedId.current !== null) {
      initializedId.current = null;
      setValues(EMPTY_TERM); setInitialValues(EMPTY_TERM); setTermName('');
      setFieldErrors({}); setRemoteErrors(null); setAttempted(false); setSaved(false);
      setFormError(''); setSubmitting(false); setLoad({ status: 'ready', error: null });
    }
    return () => { requestId.current += 1; };
  }, [isEditing, loadTerm]);

  function handleChange(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
  }

  function handleBlur(event) {
    if (!attempted) return;
    const affected = TERM_DEPENDENT_FIELDS[event.target.name];
    const next = validateTerm(values);
    setFieldErrors((current) => {
      const errors = { ...current };
      for (const name of affected) {
        if (next[name]) errors[name] = next[name];
        else delete errors[name];
      }
      return errors;
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setAttempted(true);
    setFormError('');
    const localErrors = validateTerm(values);
    setFieldErrors(localErrors);
    if (Object.keys(localErrors).length) return;
    const id = ++requestId.current;
    setSubmitting(true);
    try {
      const { data } = isEditing ? await updateTerm(termId, values) : await createTerm(values);
      // Ignore late responses after unmount; this does not cancel a server-side write.
      if (id !== requestId.current) return;
      // Commit the guard's clean state before the router evaluates this navigation.
      flushSync(() => { setSaved(true); setSubmitting(false); });
      navigate('/terms', { state: { message: `${data.name} was ${isEditing ? 'updated' : 'created'}.` } });
    } catch (error) {
      if (id !== requestId.current) return;
      const details = Array.isArray(error.details) ? error.details : [];
      const knownFields = Object.keys(EMPTY_TERM);
      const fieldDetails = details.filter((detail) => knownFields.includes(detail.path));
      const remote = fieldDetails.filter(({ message }) => /already exists|dates overlap/i.test(message));
      setRemoteErrors(remote.map((detail) => ({ ...detail, values: { ...values }, dependencies: /already exists/i.test(detail.message) ? ['academicYear', 'season'] : ['termStart', 'termEnd'] })));
      setFieldErrors(groupTermErrors(fieldDetails.filter((detail) => !remote.includes(detail))));
      const general = details.filter((detail) => !knownFields.includes(detail.path)).map((detail) => detail.message);
      setFormError(general.length ? general.join(' ') : !fieldDetails.length || [401, 403].includes(error.status) ? error.message : '');
      setSubmitting(false);
    }
  }

  const errors = { ...fieldErrors };
  if (remoteErrors) {
    for (const { path, message, dependencies, values: previous } of remoteErrors) {
      const stale = dependencies.some((name) => previous[name] !== values[name]);
      errors[path] = [...new Set([...(errors[path] || []), stale ? `${message} Values changed. Save to recheck with the server.` : message])];
    }
  }

  const inputProps = (name) => ({
    id: name,
    name,
    value: values[name],
    onChange: handleChange,
    onBlur: handleBlur,
    disabled: submitting,
    'aria-invalid': Boolean(errors[name]?.length),
    'aria-describedby': errors[name]?.length ? `${name}-error` : undefined,
  });

  return (
    <div className="page-stack">
      <UnsavedChangesGuard dirty={!saved && JSON.stringify(values) !== JSON.stringify(initialValues)} busy={submitting} />
      <PageHeading backTo="/terms" backLabel="Academic terms" eyebrow="Administration" title={isEditing ? `Edit ${termName || 'term'}` : 'New academic term'} description="Winter starts in the first year of the academic year. Spring and Summer start in the second. Terms cannot overlap." />
      <ResourceState status={load.status} error={load.error} onRetry={loadTerm}>
        <form className="panel course-form" onSubmit={handleSubmit} noValidate>
          {formError && <div className="form-error" role="alert">{formError}</div>}
          <div className="course-grid">
            <Field name="academicYear" label="Academic year" error={errors.academicYear}><input {...inputProps('academicYear')} placeholder="2026/2027" autoComplete="off" /></Field>
            <Field name="season" label="Season" error={errors.season}><select {...inputProps('season')}>{TERM_SEASONS.map((season) => <option key={season}>{season}</option>)}</select></Field>
            {TERM_DATE_FIELDS.map(({ name, label }) => (
              <Field key={name} name={name} label={label} error={errors[name]}><input type="date" {...inputProps(name)} /></Field>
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
