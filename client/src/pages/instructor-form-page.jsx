import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Save } from 'lucide-react';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import UnsavedChangesGuard from '../components/unsaved-changes-guard.jsx';
import { useResource } from '../hooks/use-resource.js';
import { createInstructor, getInstructor, updateInstructor } from '../services/instructor-service.js';
import '../styles/catalogue.css';
import '../styles/instructor-contacts.css';

const EMPTY_INSTRUCTOR = { fullName: '', email: '', office: '' };
const FIELDS = Object.keys(EMPTY_INSTRUCTOR);
const GUC_STAFF_EMAIL = /^[^\s@]+@guc\.edu\.eg$/i;

// Same rules as the server, so most mistakes show before saving
function validateInstructor(values) {
  const errors = {};
  if (values.fullName.trim().length < 2) errors.fullName = ['Enter the instructor\'s full name.'];
  if (!values.email.trim()) errors.email = ['Enter the instructor\'s GUC email.'];
  else if (!GUC_STAFF_EMAIL.test(values.email.trim())) errors.email = ['Use a GUC staff email ending in @guc.edu.eg.'];
  if (values.office.trim().length > 100) errors.office = ['Keep the office under 100 characters.'];
  return errors;
}

const loadNothing = async () => null;

function Field({ name, label, hint, error, children }) {
  return (
    <div className="term-field">
      <label htmlFor={name}>{label}</label>
      {children}
      {hint && <p className="muted">{hint}</p>}
      {error?.length > 0 && <div className="field-error" id={`${name}-error`}>{error.map((message) => <p key={message}>{message}</p>)}</div>}
    </div>
  );
}

// /instructors/new and /instructors/:instructorId/edit (Sprint 3)
export default function InstructorFormPage() {
  const { instructorId } = useParams();
  const isEditing = Boolean(instructorId);
  const navigate = useNavigate();
  const { data, status, error, retry } = useResource(isEditing ? getInstructor : loadNothing, isEditing ? [instructorId] : []);
  const loaded = data?.instructor;
  const [values, setValues] = useState(EMPTY_INSTRUCTOR);
  const [initialValues, setInitialValues] = useState(EMPTY_INSTRUCTOR);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);

  // Fill the form once the instructor loads
  useEffect(() => {
    if (!loaded) return;
    const initial = { fullName: loaded.fullName, email: loaded.email, office: loaded.office ?? '' };
    setValues(initial);
    setInitialValues(initial);
  }, [loaded]);

  function handleChange(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
    setFieldErrors((current) => ({ ...current, [name]: undefined }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setFormError('');
    const localErrors = validateInstructor(values);
    setFieldErrors(localErrors);
    if (Object.keys(localErrors).length) return;
    const body = { fullName: values.fullName.trim(), email: values.email.trim(), office: values.office.trim() };
    setSubmitting(true);
    try {
      const { instructor } = isEditing ? await updateInstructor(null, instructorId, body) : await createInstructor(null, body);
      // Commit the guard's clean state before the router evaluates this navigation
      flushSync(() => { setSaved(true); setSubmitting(false); });
      navigate('/instructors', { state: { message: `${instructor.fullName} was ${isEditing ? 'updated' : 'added'}. Students see the changes in their schedule.` } });
    } catch (cause) {
      const details = Array.isArray(cause.details) ? cause.details : [];
      const known = details.filter((detail) => FIELDS.includes(detail.path) && detail.message);
      setFieldErrors(Object.fromEntries(known.map((detail) => [detail.path, [detail.message]])));
      setFormError(cause.message);
      setSubmitting(false);
    }
  }

  const inputProps = (name) => ({
    id: name,
    name,
    value: values[name],
    onChange: handleChange,
    disabled: submitting,
    'aria-invalid': Boolean(fieldErrors[name]?.length),
    'aria-describedby': fieldErrors[name]?.length ? `${name}-error` : undefined,
  });

  return (
    <section className="page-stack" aria-label={isEditing ? 'Edit instructor' : 'Add instructor'}>
      <UnsavedChangesGuard dirty={!saved && JSON.stringify(values) !== JSON.stringify(initialValues)} busy={submitting} />
      <PageHeading
        eyebrow="Administration"
        title={isEditing ? `Edit ${loaded?.fullName || 'instructor'}` : 'Add instructor'}
        description="Students see the email and office of the lecturers and TAs who teach their groups."
        backTo="/instructors"
        backLabel="Back to instructors"
      />
      <ResourceState status={status} error={error} onRetry={retry}>
        <form className="panel course-form" onSubmit={handleSubmit} noValidate>
          {formError && <div className="form-error" role="alert">{formError}</div>}
          <div className="course-grid">
            <Field name="fullName" label="Full name" error={fieldErrors.fullName}><input {...inputProps('fullName')} autoComplete="off" maxLength={120} /></Field>
            <Field name="email" label="GUC email" error={fieldErrors.email}><input {...inputProps('email')} type="email" autoComplete="off" placeholder="name@guc.edu.eg" maxLength={200} /></Field>
            <Field name="office" label="Office (optional)" hint="For example C7.214. Leave it empty if it is not known yet." error={fieldErrors.office}><input {...inputProps('office')} autoComplete="off" maxLength={100} /></Field>
          </div>
          <div className="course-form-actions">
            <Link className="button button-secondary" to="/instructors">Cancel</Link>
            <button className="button button-primary" type="submit" disabled={submitting}><Save size={16} aria-hidden="true" />{submitting ? 'Saving...' : isEditing ? 'Save changes' : 'Add instructor'}</button>
          </div>
        </form>
      </ResourceState>
    </section>
  );
}
