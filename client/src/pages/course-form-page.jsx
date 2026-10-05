import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Plus, Save, Search, X } from 'lucide-react';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { createCourse, getCourse, listCourses, updateCourse } from '../services/course-service.js';
import { COURSE_TYPE_LABELS, MAJORS, SEASONS, SEMESTERS } from '../utils/course-format.js';
import '../styles/terms.css';
import '../styles/courses.css';

const SEARCH_DELAY_MS = 300;
const MAX_PREREQUISITES = 10;
// Shown while fields are highlighted; hidden once every highlighted field has been edited.
const FIX_FIELDS = 'Fix the highlighted fields and try again.';
const HOUR_FIELDS = [
  { name: 'lectureHours', label: 'Lecture' },
  { name: 'tutorialHours', label: 'Tutorial' },
  { name: 'labHours', label: 'Lab' },
];

const EMPTY_FORM = {
  values: { code: '', name: '', creditHours: '', lectureHours: '', tutorialHours: '', labHours: '', type: 'core' },
  plan: Object.fromEntries(MAJORS.map((major) => [major, { selected: false, semester: '1' }])),
  seasons: [],
  prerequisites: [],
};

// Number inputs hold strings; the API needs numbers (or nothing, so it can say "is required").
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
    plan: Object.fromEntries(
      MAJORS.map((major) => [major, { selected: Boolean(entryFor(major)), semester: String(entryFor(major)?.semester ?? 1) }]),
    ),
    seasons: course.offeringSeasons,
    prerequisites: course.prerequisites,
  };
}

function toPayload({ values, plan, seasons, prerequisites }) {
  return {
    code: values.code,
    name: values.name,
    creditHours: toNumber(values.creditHours),
    // An empty breakdown field means 0 hours of that session type.
    lectureHours: toNumber(values.lectureHours) ?? 0,
    tutorialHours: toNumber(values.tutorialHours) ?? 0,
    labHours: toNumber(values.labHours) ?? 0,
    type: values.type,
    studyPlan: MAJORS.filter((major) => plan[major].selected).map((major) => ({
      major,
      semester: Number(plan[major].semester),
    })),
    // Keeps Winter, Spring, Summer order whatever order the boxes were ticked in.
    offeringSeasons: SEASONS.filter((season) => seasons.includes(season)),
    prerequisites: prerequisites.map((course) => course.code),
  };
}

// The API reports paths such as "studyPlan.0.semester"; each section shows the first error under it.
function toFieldErrors(details = []) {
  const errors = {};
  for (const { path, message } of details) {
    const field = path?.split('.')[0];
    if (field && !errors[field]) errors[field] = message;
  }
  return errors;
}

function FieldError({ name, error }) {
  return error ? <p className="term-field-error" id={`${name}-error`}>{error}</p> : null;
}

function Field({ name, label, error, children }) {
  return (
    <div className="term-field">
      <label htmlFor={name}>{label}</label>
      {children}
      <FieldError name={name} error={error} />
    </div>
  );
}

function BreakdownTotal({ values }) {
  const total = HOUR_FIELDS.reduce((sum, { name }) => sum + (Number(values[name]) || 0), 0);
  const credit = Number(values.creditHours) || 0;
  if (total === 0) return <p className="muted">Optional. Leave all three empty if the breakdown is unknown.</p>;
  const matches = credit === total;
  return (
    <p className={matches ? 'course-total course-total-ok' : 'course-total course-total-off'} aria-live="polite">
      Breakdown total: {total} hour(s){matches ? ', matching the credit hours.' : `. It must equal the credit hours (${credit || 'not set'}).`}
    </p>
  );
}

// Searches the catalogue by code or name; picked courses become removable chips.
function PrerequisitePicker({ selected, excludeId, onAdd, onRemove, error }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState({ search: '', courses: [], error: '' });
  const search = query.trim();

  useEffect(() => {
    if (!search) return undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      listCourses({ search, limit: 8 })
        .then(({ data }) => !cancelled && setResults({ search, courses: data, error: '' }))
        .catch((searchError) => !cancelled && setResults({ search, courses: [], error: searchError.message }));
    }, SEARCH_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search]);

  const isFull = selected.length >= MAX_PREREQUISITES;
  const isCurrent = Boolean(search) && results.search === search;
  const options = isCurrent
    ? results.courses.filter((course) => course.id !== excludeId && !selected.some((picked) => picked.id === course.id))
    : [];

  function add(course) {
    onAdd({ id: course.id, code: course.code, name: course.name });
    setQuery('');
  }

  // Enter would submit the whole form; here it picks the top match instead.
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
              <span className="course-code">{course.code}</span>
              <span>{course.name}</span>
              <button type="button" onClick={() => onRemove(course.id)} aria-label={`Remove ${course.code}`}>
                <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No prerequisites selected.</p>
      )}

      <div className="term-field">
        <label htmlFor="prerequisite-search">Add a prerequisite</label>
        <div className="input-with-icon">
          <Search size={17} aria-hidden="true" />
          <input
            id="prerequisite-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={isFull ? `At most ${MAX_PREREQUISITES} prerequisites` : 'Search by code or name'}
            disabled={isFull}
            autoComplete="off"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'prerequisites-error' : undefined}
          />
        </div>
        <FieldError name="prerequisites" error={error} />
      </div>

      <div aria-live="polite">
        {search && !isCurrent && <p className="muted">Searching...</p>}
        {isCurrent && results.error && <p className="form-error">{results.error}</p>}
        {isCurrent && !results.error && options.length === 0 && <p className="muted">No other courses match "{search}".</p>}
        {options.length > 0 && (
          <ul className="course-options">
            {options.map((course) => (
              <li key={course.id}>
                <button type="button" onClick={() => add(course)} disabled={isFull}>
                  <Plus size={14} aria-hidden="true" />
                  <span className="course-code">{course.code}</span>
                  <span>{course.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// Req 18 (create) and req 20 (edit): /admin/courses/new and /admin/courses/:courseId/edit.
export function CourseFormPage() {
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
      const notFound = error.status === 400 ? { status: 404, message: 'No course has this ID.' } : error;
      setLoad({ status: 'error', error: notFound });
    }
  }, [courseId]);

  useEffect(() => {
    if (isEditing) loadCourse();
  }, [isEditing, loadCourse]);

  // Changing a section clears its old error, so stale messages don't stay on screen.
  function update(field, changes) {
    setForm((current) => ({ ...current, ...changes(current) }));
    setFieldErrors(({ [field]: _cleared, ...rest }) => rest);
  }

  function handleValueChange(event) {
    const { name, value } = event.target;
    // The hour breakdown is checked against creditHours, so editing either clears both errors.
    const isHours = name === 'creditHours' || HOUR_FIELDS.some((field) => field.name === name);
    update(isHours ? 'creditHours' : name, (current) => ({ values: { ...current.values, [name]: value } }));
    if (isHours) setFieldErrors(({ lectureHours: _l, tutorialHours: _t, labHours: _b, ...rest }) => rest);
  }

  function changePlan(major, changes) {
    update('studyPlan', (current) => ({ plan: { ...current.plan, [major]: { ...current.plan[major], ...changes } } }));
  }

  function toggleSeason(season) {
    update('offeringSeasons', (current) => ({
      seasons: current.seasons.includes(season)
        ? current.seasons.filter((picked) => picked !== season)
        : [...current.seasons, season],
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setFormError('');
    setFieldErrors({});
    try {
      const payload = toPayload(form);
      const { data } = isEditing ? await updateCourse(courseId, payload) : await createCourse(payload);
      const message = `${data.code} ${data.name} was ${isEditing ? 'updated' : 'added to the catalogue'}.`;
      navigate(isEditing ? `/admin/courses/${data.id}` : '/admin/courses', { state: { message } });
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

  const cancelTo = isEditing ? `/admin/courses/${courseId}` : '/admin/courses';

  return (
    <div className="page-stack">
      <PageHeading
        backTo={cancelTo}
        backLabel={isEditing ? courseCode || 'Course' : 'Course catalogue'}
        eyebrow="Course catalogue"
        title={isEditing ? `Edit ${courseCode || 'course'}` : 'New course'}
        description="Codes look like CSEN 301. Prerequisites must already be in the catalogue."
      />

      <ResourceState status={load.status} error={load.error} onRetry={loadCourse}>
        <form className="panel term-form course-form" onSubmit={handleSubmit} noValidate>
          {formError && (formError !== FIX_FIELDS || Object.keys(fieldErrors).length > 0) && (
            <div className="form-error" role="alert">{formError}</div>
          )}

          <fieldset>
            <legend>Course</legend>
            <div className="term-form-grid">
              <Field name="code" label="Course code" error={fieldErrors.code}>
                <input {...inputProps('code')} placeholder="CSEN 301" autoComplete="off" />
              </Field>
              <Field name="type" label="Course type" error={fieldErrors.type}>
                <select {...inputProps('type')}>
                  {Object.entries(COURSE_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </Field>
              <div className="course-field-wide">
                <Field name="name" label="Course name" error={fieldErrors.name}>
                  <input {...inputProps('name')} placeholder="Data Structures and Algorithms" maxLength={120} autoComplete="off" />
                </Field>
              </div>
            </div>
          </fieldset>

          <fieldset>
            <legend>Hours</legend>
            <p className="muted">Credit hours are the sheet's total hours. The breakdown tells offerings how many sessions to schedule.</p>
            <div className="course-hours-grid">
              <Field name="creditHours" label="Credit hours" error={fieldErrors.creditHours}>
                <input {...inputProps('creditHours')} type="number" min="1" max="12" step="1" inputMode="numeric" />
              </Field>
              {HOUR_FIELDS.map(({ name, label }) => (
                <Field key={name} name={name} label={label} error={fieldErrors[name]}>
                  <input {...inputProps(name)} type="number" min="0" max="12" step="1" inputMode="numeric" placeholder="0" />
                </Field>
              ))}
            </div>
            <BreakdownTotal values={form.values} />
          </fieldset>

          <fieldset aria-describedby={fieldErrors.studyPlan ? 'studyPlan-error' : undefined}>
            <legend>Major and recommended semester</legend>
            <p className="muted">Tick each major that studies the course. Shared courses can sit in different semesters per major.</p>
            <div className="course-plan">
              {MAJORS.map((major) => (
                <div className="course-plan-row" key={major}>
                  <label className="course-check">
                    <input
                      type="checkbox"
                      checked={form.plan[major].selected}
                      onChange={(event) => changePlan(major, { selected: event.target.checked })}
                    />
                    {major}
                  </label>
                  <label className="sr-only" htmlFor={`semester-${major}`}>{major} semester</label>
                  <select
                    id={`semester-${major}`}
                    value={form.plan[major].semester}
                    onChange={(event) => changePlan(major, { semester: event.target.value })}
                    disabled={!form.plan[major].selected}
                  >
                    {SEMESTERS.map((semester) => (
                      <option key={semester} value={semester}>Semester {semester}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            <FieldError name="studyPlan" error={fieldErrors.studyPlan} />
          </fieldset>

          <fieldset aria-describedby={fieldErrors.offeringSeasons ? 'offeringSeasons-error' : undefined}>
            <legend>Offering seasons</legend>
            <div className="course-seasons">
              {SEASONS.map((season) => (
                <label className="course-check" key={season}>
                  <input type="checkbox" checked={form.seasons.includes(season)} onChange={() => toggleSeason(season)} />
                  {season}
                </label>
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
              onRemove={(id) =>
                update('prerequisites', (current) => ({
                  prerequisites: current.prerequisites.filter((course) => course.id !== id),
                }))
              }
            />
          </fieldset>

          <div className="term-form-actions">
            <Link className="button button-secondary" to={cancelTo}>Cancel</Link>
            <button className="button button-primary" type="submit" disabled={submitting}>
              <Save size={16} aria-hidden="true" />
              {submitting ? 'Saving...' : isEditing ? 'Save changes' : 'Create course'}
            </button>
          </div>
        </form>
      </ResourceState>
    </div>
  );
}
