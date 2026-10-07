import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Plus, Save, Search, X } from 'lucide-react';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { ApiSession } from '../components/api-session.jsx';
import { createCourse, getCourse, listCourses, updateCourse } from '../services/course-service.js';
import { COURSE_TYPE_LABELS, MAJORS, SEASONS, SEMESTERS } from '../utils/course-format.js';
import '../styles/catalogue.css';

const SEARCH_DELAY_MS = 300;
const MAX_PREREQUISITES = 10;
const HOUR_FIELDS = [
  { name: 'lectureHours', label: 'Lecture' },
  { name: 'tutorialHours', label: 'Tutorial' },
  { name: 'labHours', label: 'Lab' },
];
const FIX_FIELDS = 'Fix the highlighted fields and try again.';
const EMPTY_FORM = {
  values: { code: '', name: '', creditHours: '', lectureHours: '', tutorialHours: '', labHours: '', type: 'core' },
  plan: Object.fromEntries(MAJORS.map((major) => [major, { selected: false, semester: '1' }])),
  seasons: [],
  prerequisites: [],
};

const toNumber = (value) => (value === '' ? undefined : Number(value));

function toFormState(course) {
  const entryFor = (major) => course.studyPlan.find((entry) => entry.major === major);
  return {
    values: {
      code: course.code,
      name: course.name,
      creditHours: String(course.creditHours),
      lectureHours: String(course.lectureHours),
      tutorialHours: String(course.tutorialHours),
      labHours: String(course.labHours),
      type: course.type,
    },
    plan: Object.fromEntries(MAJORS.map((major) => [major, { selected: Boolean(entryFor(major)), semester: String(entryFor(major)?.semester ?? 1) }])),
    seasons: course.offeringSeasons,
    prerequisites: course.prerequisites,
  };
}

function toPayload(form) {
  return {
    code: form.values.code,
    name: form.values.name,
    creditHours: toNumber(form.values.creditHours),
    lectureHours: toNumber(form.values.lectureHours) ?? 0,
    tutorialHours: toNumber(form.values.tutorialHours) ?? 0,
    labHours: toNumber(form.values.labHours) ?? 0,
    type: form.values.type,
    studyPlan: MAJORS.filter((major) => form.plan[major].selected).map((major) => ({ major, semester: Number(form.plan[major].semester) })),
    offeringSeasons: SEASONS.filter((season) => form.seasons.includes(season)),
    prerequisites: form.prerequisites.map((course) => course.code),
  };
}

function toFieldErrors(details = []) {
  const errors = {};
  for (const { path, message } of details) {
    const field = path?.split('.')[0];
    if (field && !errors[field]) errors[field] = message;
  }
  return errors;
}

function FieldError({ name, error }) {
  return error ? <p className="field-error" id={`${name}-error`}>{error}</p> : null;
}

function Field({ name, label, error, children }) {
  return <div className="term-field"><label htmlFor={name}>{label}</label>{children}<FieldError name={name} error={error} /></div>;
}

function BreakdownTotal({ values }) {
  const total = HOUR_FIELDS.reduce((sum, { name }) => sum + (Number(values[name]) || 0), 0);
  const credit = Number(values.creditHours) || 0;
  if (total === 0) return <p className="muted">Leave all three at 0 when the sheet has no breakdown.</p>;
  const matches = credit === total;
  return <p className={matches ? 'course-total course-total-ok' : 'course-total course-total-off'} aria-live="polite">Breakdown total: {total}. {matches ? 'It matches the credit hours.' : `It must equal the credit hours (${credit || 'not set'}).`}</p>;
}

function PrerequisitePicker({ selected, excludeId, onAdd, onRemove, error }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState({ search: '', courses: [], error: '' });
  const search = query.trim();

  useEffect(() => {
    if (!search) return undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      listCourses({ search, limit: 8 })
        .then(({ data }) => { if (!cancelled) setResults({ search, courses: data, error: '' }); })
        .catch((searchError) => { if (!cancelled) setResults({ search, courses: [], error: searchError.message }); });
    }, SEARCH_DELAY_MS);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [search]);

  const isFull = selected.length >= MAX_PREREQUISITES;
  const isCurrent = Boolean(search) && results.search === search;
  const options = isCurrent ? results.courses.filter((course) => course.id !== excludeId && !selected.some((picked) => picked.id === course.id)) : [];

  function add(course) {
    onAdd({ id: course.id, code: course.code, name: course.name });
    setQuery('');
  }

  function handleKeyDown(event) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (options.length > 0 && !isFull) add(options[0]);
  }

  return (
    <div className="course-picker">
      {selected.length > 0 ? (
        <ul className="course-chips" aria-label="Selected prerequisites">
          {selected.map((course) => (
            <li key={course.id} className="course-chip">
              <span className="course-code">{course.code}</span><span>{course.name}</span>
              <button type="button" onClick={() => onRemove(course.id)} aria-label={`Remove ${course.code}`}><X size={14} aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
      ) : <p className="muted">No prerequisites selected.</p>}
      <Field name="prerequisite-search" label="Add a prerequisite" error={error}>
        <div className="input-with-icon">
          <Search size={17} aria-hidden="true" />
          <input id="prerequisite-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={handleKeyDown} placeholder={isFull ? `At most ${MAX_PREREQUISITES} prerequisites` : 'Search by code or name'} disabled={isFull} autoComplete="off" aria-invalid={Boolean(error)} aria-describedby={error ? 'prerequisites-error' : undefined} />
        </div>
      </Field>
      <div aria-live="polite">
        {search && !isCurrent && <p className="muted">Searching...</p>}
        {isCurrent && results.error && <p className="form-error">{results.error}</p>}
        {isCurrent && !results.error && options.length === 0 && <p className="muted">No other courses match "{search}".</p>}
        {options.length > 0 && (
          <ul className="course-options">
            {options.map((course) => (
              <li key={course.id}><button type="button" onClick={() => add(course)} disabled={isFull}><Plus size={14} aria-hidden="true" /><span className="course-code">{course.code}</span><span>{course.name}</span></button></li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function CourseForm() {
  const { courseId } = useParams();
  const isEditing = Boolean(courseId);
  const navigate = useNavigate();
  const [load, setLoad] = useState({ status: isEditing ? 'loading' : 'ready', error: null });
  const [form, setForm] = useState(EMPTY_FORM);
  const [courseCode, setCourseCode] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadCourse = useCallback(async () => {
    setLoad({ status: 'loading', error: null });
    try {
      const { data } = await getCourse(courseId);
      setForm(toFormState(data));
      setCourseCode(data.code);
      setLoad({ status: 'ready', error: null });
    } catch (error) {
      setLoad({ status: 'error', error: error.status === 400 ? { status: 404, message: 'No course has this ID.' } : error });
    }
  }, [courseId]);

  useEffect(() => { if (isEditing) loadCourse(); }, [isEditing, loadCourse]);

  function update(field, changes) {
    setForm((current) => ({ ...current, ...changes(current) }));
    setFieldErrors(({ [field]: _cleared, ...rest }) => rest);
  }

  function handleValueChange(event) {
    const { name, value } = event.target;
    const isHours = name === 'creditHours' || HOUR_FIELDS.some((field) => field.name === name);
    update(isHours ? 'creditHours' : name, (current) => ({ values: { ...current.values, [name]: value } }));
    if (isHours) setFieldErrors(({ lectureHours: _l, tutorialHours: _t, labHours: _b, ...rest }) => rest);
  }

  function toggleSeason(season) {
    update('offeringSeasons', (current) => {
      const selected = current.seasons.includes(season);
      let seasons = selected ? current.seasons.filter((item) => item !== season) : [...current.seasons, season];
      if (!selected && (season === 'Winter' || season === 'Spring')) {
        seasons = seasons.filter((item) => item !== (season === 'Winter' ? 'Spring' : 'Winter'));
      }
      return { seasons };
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setFormError('');
    setFieldErrors({});
    try {
      const { data } = isEditing ? await updateCourse(courseId, toPayload(form)) : await createCourse(toPayload(form));
      const message = `${data.code} ${data.name} was ${isEditing ? 'updated' : 'added to the catalogue'}.`;
      navigate(isEditing ? `/catalogue/${data.id}` : '/catalogue', { state: { message } });
    } catch (error) {
      const errors = toFieldErrors(error.details);
      setFieldErrors(errors);
      setFormError(Object.keys(errors).length > 0 ? FIX_FIELDS : error.message);
      setSubmitting(false);
    }
  }

  const inputProps = (name) => ({
    id: name,
    name,
    value: form.values[name],
    onChange: handleValueChange,
    'aria-invalid': Boolean(fieldErrors[name]),
    'aria-describedby': fieldErrors[name] ? `${name}-error` : undefined,
  });
  const cancelTo = isEditing ? `/catalogue/${courseId}` : '/catalogue';

  return (
    <div className="page-stack">
      <PageHeading backTo={cancelTo} backLabel={isEditing ? courseCode || 'Course' : 'Course catalogue'} eyebrow="Course catalogue" title={isEditing ? `Edit ${courseCode || 'course'}` : 'New course'} description="The catalogue stores the computer-science major as CS. A course is offered in Winter or Spring, not both, and Summer can be added to either." />
      <ResourceState status={load.status} error={load.error} onRetry={loadCourse}>
        <form className="panel course-form" onSubmit={handleSubmit} noValidate>
          {formError && (formError !== FIX_FIELDS || Object.keys(fieldErrors).length > 0) && <div className="form-error" role="alert">{formError}</div>}
          <fieldset>
            <legend>Course</legend>
            <div className="course-grid">
              <Field name="code" label="Course code" error={fieldErrors.code}><input {...inputProps('code')} placeholder="CSEN 301" autoComplete="off" /></Field>
              <Field name="type" label="Course type" error={fieldErrors.type}><select {...inputProps('type')}>{Object.entries(COURSE_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
              <div className="course-field-wide"><Field name="name" label="Course name" error={fieldErrors.name}><input {...inputProps('name')} maxLength={120} autoComplete="off" /></Field></div>
            </div>
          </fieldset>
          <fieldset>
            <legend>Hours</legend>
            <div className="course-hours-grid">
              <Field name="creditHours" label="Credit hours" error={fieldErrors.creditHours}><input {...inputProps('creditHours')} type="number" min="1" max="12" step="1" /></Field>
              {HOUR_FIELDS.map(({ name, label }) => (
                <Field key={name} name={name} label={label} error={fieldErrors[name]}><input {...inputProps(name)} type="number" min="0" max="12" step="1" placeholder="0" /></Field>
              ))}
            </div>
            <BreakdownTotal values={form.values} />
          </fieldset>
          <fieldset>
            <legend>Major and recommended semester</legend>
            <p className="muted">CS is the computer-science major in this database. DMET is Digital Media Engineering.</p>
            <div className="course-plan">
              {MAJORS.map((major) => (
                <div className="course-plan-row" key={major}>
                  <label className="course-check"><input type="checkbox" checked={form.plan[major].selected} onChange={(event) => update('studyPlan', (current) => ({ plan: { ...current.plan, [major]: { ...current.plan[major], selected: event.target.checked } } }))} />{major}</label>
                  <label className="sr-only" htmlFor={`semester-${major}`}>{major} semester</label>
                  <select id={`semester-${major}`} value={form.plan[major].semester} disabled={!form.plan[major].selected} onChange={(event) => update('studyPlan', (current) => ({ plan: { ...current.plan, [major]: { ...current.plan[major], semester: event.target.value } } }))}>{SEMESTERS.map((semester) => <option key={semester} value={semester}>Semester {semester}</option>)}</select>
                </div>
              ))}
            </div>
            <FieldError name="studyPlan" error={fieldErrors.studyPlan} />
          </fieldset>
          <fieldset>
            <legend>Offering seasons</legend>
            <div className="course-seasons">
              {SEASONS.map((season) => (
                <label className="course-check" key={season}><input type="checkbox" checked={form.seasons.includes(season)} onChange={() => toggleSeason(season)} />{season}</label>
              ))}
            </div>
            <FieldError name="offeringSeasons" error={fieldErrors.offeringSeasons} />
          </fieldset>
          <fieldset>
            <legend>Prerequisites</legend>
            <PrerequisitePicker
              selected={form.prerequisites}
              excludeId={courseId}
              error={fieldErrors.prerequisites}
              onAdd={(course) => update('prerequisites', (current) => ({ prerequisites: [...current.prerequisites, course] }))}
              onRemove={(id) => update('prerequisites', (current) => ({ prerequisites: current.prerequisites.filter((course) => course.id !== id) }))}
            />
          </fieldset>
          <div className="course-form-actions">
            <Link className="button button-secondary" to={cancelTo}>Cancel</Link>
            <button className="button button-primary" type="submit" disabled={submitting}><Save size={16} aria-hidden="true" />{submitting ? 'Saving...' : isEditing ? 'Save changes' : 'Create course'}</button>
          </div>
        </form>
      </ResourceState>
    </div>
  );
}

export default function CourseFormPage() {
  return <ApiSession>{(user) => (user.role === 'admin' ? <CourseForm /> : <p className="form-error">Only an administrator can change the catalogue.</p>)}</ApiSession>;
}
