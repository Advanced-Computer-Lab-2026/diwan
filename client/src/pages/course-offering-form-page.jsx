import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CoursePreview, EligibleGroupsEditor, InstructorPicker, OfferingField, RequestError, courseFor, fieldErrorsFrom, fieldProps, formatTerm, idOf, offeringDetailPath, offeringListPath } from '../components/course-offering-forms.jsx';
import { UnsavedChangesGuard } from '../components/unsaved-changes-guard.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { createCourseOffering, getCourseOffering, getCourseOfferings, getOfferingSetup, updateCourseOffering } from '../services/course-offering-service.js';
import '../styles/course-offerings.css';

export default function CourseOfferingFormPage() {
  const { user } = useAuth();
  return user?.role === 'administrator' ? <OfferingFormLoader /> : <ResourceState status="error" error={{ status: 403, message: 'Only administrators can manage course offerings.' }} />;
}

function OfferingFormLoader() {
  const { offeringId } = useParams();
  const options = useResource(getOfferingSetup);
  return <ResourceState status={options.status} error={options.error} onRetry={options.retry} empty={options.status === 'success' && !options.data.terms.length} emptyTitle="No academic terms yet" emptyDescription="Add an academic term before creating an offering.">
    {options.data && (offeringId ? <ExistingOfferingForm key={offeringId} offeringId={offeringId} setup={options.data} /> : <OfferingMetadataForm setup={options.data} />)}
  </ResourceState>;
}

function ExistingOfferingForm({ offeringId, setup }) {
  const resource = useResource(getCourseOffering, [offeringId]);
  return <ResourceState status={resource.status} error={resource.error} onRetry={resource.retry}>{resource.data && <OfferingMetadataForm setup={setup} offering={resource.data} />}</ResourceState>;
}

function OfferingMetadataForm({ setup, offering }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const editing = Boolean(offering);
  const [form, setForm] = useState(() => ({
    termId: offering ? idOf(offering.termId) : idOf(setup.terms.find((term) => idOf(term) === params.get('term')) ?? setup.terms[0]),
    courseId: offering ? idOf(offering.courseId) : '',
    instructorIds: offering?.instructorIds?.map(idOf) ?? [],
    eligibleGroups: offering?.eligibleGroups?.map(({ major, semester }) => ({ major, semester })) ?? [],
  }));
  const [baseline, setBaseline] = useState(() => JSON.stringify(form));
  const [search, setSearch] = useState('');
  const [availability, setAvailability] = useState('all');
  const [busy, setBusy] = useState(false);
  const [requestError, setRequestError] = useState(null);
  const [errors, setErrors] = useState({});
  const submitting = useRef(false);
  const saveAttempt = useRef(0);
  // Invalidating the attempt ignores late UI completions; it does not cancel server writes.
  useEffect(() => () => { saveAttempt.current += 1; }, []);
  const formRef = useRef(null);
  const existing = useResource(getCourseOfferings, [form.termId]);
  const term = setup.terms.find((record) => idOf(record) === form.termId) ?? offering?.termId;
  const course = offering ? courseFor(offering, setup) : setup.courses.find((record) => idOf(record) === form.courseId);
  const listPath = offeringListPath(params.get('returnTo'), form.termId);
  const backPath = editing ? offeringDetailPath(idOf(offering), listPath) : listPath;
  const offeredIds = (existing.data ?? []).map((record) => idOf(record.courseId));
  const reasonFor = (record) => offeredIds.includes(idOf(record)) ? 'Already offered in this term' : Array.isArray(record.offeringSeasons) && !record.offeringSeasons.includes(term.season) ? `Not offered in ${term.season}` : '';
  const query = search.trim().toLowerCase();
  const courses = [...setup.courses].sort((first, second) => first.code.localeCompare(second.code)).filter((record) => idOf(record) === form.courseId || ((!query || `${record.code} ${record.name}`.toLowerCase().includes(query)) && (availability !== 'available' || !reasonFor(record))));
  const update = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== field && !key.startsWith(`${field}.`))));
  };

  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    const details = [];
    if (!editing && (!form.courseId || !course || reasonFor(course))) details.push({ path: 'courseId', message: course ? reasonFor(course) : 'Choose an available course.' });
    if (!form.instructorIds.length) details.push({ path: 'instructorIds', message: 'Select at least one instructor.' });
    if (!form.eligibleGroups.length) details.push({ path: 'eligibleGroups', message: 'Add at least one eligible group.' });
    const groupKeys = new Set();
    form.eligibleGroups.forEach((group, index) => {
      if (!group.major) details.push({ path: `eligibleGroups.${index}.major`, message: 'Choose a major.' });
      if (!Number.isInteger(Number(group.semester)) || Number(group.semester) < 1 || Number(group.semester) > 10) details.push({ path: `eligibleGroups.${index}.semester`, message: 'Choose a semester from 1 to 10.' });
      const key = `${group.major}:${group.semester}`;
      if (groupKeys.has(key)) details.push({ path: 'eligibleGroups', message: 'Eligible major and semester pairs must be unique.' });
      groupKeys.add(key);
    });
    if (details.length) {
      const error = { message: 'Fix the highlighted fields before saving.', details };
      flushSync(() => { setErrors(fieldErrorsFrom(error)); setRequestError(error); });
      formRef.current.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }
    if (!editing && existing.status !== 'success') return;
    submitting.current = true;
    const attempt = ++saveAttempt.current;
    setBusy(true);
    setRequestError(null);
    setErrors({});
    try {
      const body = { instructorIds: form.instructorIds, eligibleGroups: form.eligibleGroups.map(({ major, semester }) => ({ major, semester: Number(semester) })) };
      const saved = editing ? await updateCourseOffering(user, idOf(offering), body) : await createCourseOffering(user, { ...body, courseId: form.courseId, termId: form.termId });
      if (attempt !== saveAttempt.current) return;
      const savedContext = new URL(listPath, 'https://diwan.local');
      savedContext.searchParams.set('term', form.termId);
      flushSync(() => { setBaseline(JSON.stringify(form)); setBusy(false); });
      navigate(offeringDetailPath(idOf(saved), `/course-offerings?${savedContext.searchParams}`), { replace: true, state: { notice: editing ? 'Offering metadata saved.' : `${course.code} was created as a draft. Add teaching groups in the Lectures, Tutorials and Labs sections.` } });
    } catch (error) {
      if (attempt !== saveAttempt.current) return;
      flushSync(() => { setErrors(fieldErrorsFrom(error)); setRequestError(error); setBusy(false); });
      formRef.current.querySelector('[aria-invalid="true"]')?.focus();
    } finally { if (attempt === saveAttempt.current) submitting.current = false; }
  }

  return (
    <section className="page-stack offering-workspace">
      <UnsavedChangesGuard dirty={JSON.stringify(form) !== baseline} busy={busy} />
      <PageHeading eyebrow="Course offerings" title={editing ? `Edit ${course.code || form.courseId}` : 'New course offering'} description={editing ? 'Update instructors and eligibility. Course, term and publication status remain unchanged.' : 'Create a private draft with basic metadata. Add teaching groups after saving.'} backTo={backPath} backLabel={editing ? 'Back to offering' : 'Back to course offerings'} />
      <form className="panel offering-form" ref={formRef} onSubmit={submit} noValidate aria-label={editing ? 'Edit offering metadata' : 'Create draft offering'}>
        <RequestError error={requestError} />
        <fieldset className="offering-fieldset" disabled={busy}>
          <legend>Course and term</legend>
          <div className="offering-form-grid">
            <OfferingField id="offering-term" label="Academic term" error={errors.termId}>
              {editing ? <input id="offering-term" readOnly value={formatTerm(term)} /> : <select {...fieldProps('offering-term', errors.termId)} required value={form.termId} onChange={(event) => { setForm((current) => ({ ...current, termId: event.target.value, courseId: '', eligibleGroups: [] })); setErrors({}); }}>{setup.terms.map((record) => <option key={idOf(record)} value={idOf(record)}>{formatTerm(record)}</option>)}</select>}
            </OfferingField>
            {editing && <OfferingField id="offering-course" label="Course"><input id="offering-course" readOnly value={`${course.code || form.courseId} / ${course.name || 'Course'}`} /></OfferingField>}
          </div>
          {!editing && <>
            <ResourceState status={existing.status} error={existing.error} onRetry={existing.retry} />
            <div className="offering-form-grid offering-course-filters">
              <OfferingField id="offering-course-search" label="Find a course"><input id="offering-course-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Course code or name" /></OfferingField>
              <OfferingField id="offering-availability" label="Course availability"><select id="offering-availability" value={availability} onChange={(event) => setAvailability(event.target.value)}><option value="all">All catalogue courses</option><option value="available">Available in this term</option></select></OfferingField>
            </div>
            <OfferingField id="offering-course" label="Course" error={errors.courseId}>
              <select {...fieldProps('offering-course', errors.courseId)} required value={form.courseId} disabled={existing.status !== 'success'} onChange={(event) => {
                const selected = setup.courses.find((record) => idOf(record) === event.target.value);
                setForm((current) => ({ ...current, courseId: event.target.value, eligibleGroups: selected?.studyPlan?.map(({ major, semester }) => ({ major, semester })) ?? [] }));
                setErrors({});
              }}><option value="">Choose an available course</option>{courses.map((record) => <option key={idOf(record)} value={idOf(record)} disabled={Boolean(reasonFor(record))}>{record.code} / {record.name}{reasonFor(record) ? ` - ${reasonFor(record)}` : ''}</option>)}</select>
            </OfferingField>
            <p className="muted">Courses already offered or outside their offering season are disabled with a reason.</p>
            {!courses.length && <p role="status" className="muted">No courses match these filters. Change the search or availability filter.</p>}
          </>}
        </fieldset>
        <CoursePreview course={course} />
        <InstructorPicker instructors={setup.instructors} value={form.instructorIds} disabled={busy} errors={errors} onChange={(value) => update('instructorIds', value)} />
        <EligibleGroupsEditor value={form.eligibleGroups} course={course} disabled={busy} errors={errors} onChange={(value) => update('eligibleGroups', value)} />
        <div className="offering-actions offering-actions-end"><Link className="button button-secondary" to={backPath} aria-disabled={busy} onClick={(event) => { if (busy) event.preventDefault(); }}>Cancel</Link><button type="submit" className="button button-primary" disabled={busy || (!editing && existing.status !== 'success')}>{busy ? 'Saving...' : editing ? 'Save metadata' : 'Create draft offering'}</button></div>
      </form>
    </section>
  );
}
