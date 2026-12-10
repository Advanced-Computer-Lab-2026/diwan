import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CoursePreview, RequestError, SlotFields, courseFor, emptySlot, fieldErrorsFrom, formatTerm, idOf, offeringDetailPath, offeringListPath, tabForType, toSlotBody, toSlotForm } from '../components/course-offering-forms.jsx';
import { UnsavedChangesGuard } from '../components/unsaved-changes-guard.jsx';
import { GroupInstructorPicker } from '../components/group-instructor-picker.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { SLOT_TYPES, addSlot, getCourseOffering, getOfferingSetup, updateSlot } from '../services/course-offering-service.js';
import { formatCount } from '../utils/format.js';
import '../styles/course-offerings.css';

export default function CourseOfferingSlotFormPage() {
  const { user } = useAuth();
  return user?.role === 'administrator' ? <SlotFormLoader /> : <ResourceState status="error" error={{ status: 403, message: 'Only administrators can manage teaching groups.' }} />;
}

function SlotFormLoader() {
  const { offeringId, slotId } = useParams();
  const [params] = useSearchParams();
  const resource = useResource(getCourseOffering, [offeringId]);
  const options = useResource(getOfferingSetup);
  const slot = resource.data?.slots.find((record) => idOf(record) === slotId);
  const type = slotId ? slot?.type : params.get('type');
  return <ResourceState status={resource.status} error={resource.error} onRetry={resource.retry}>
    <ResourceState status={options.status} error={options.error} onRetry={options.retry}>
      {resource.data && options.data && (slotId && !slot ? <ResourceState status="error" error={{ status: 404, message: 'This teaching group does not belong to this offering.' }} /> : !SLOT_TYPES.includes(type) ? <div className="panel" role="alert"><h2>Choose a teaching group type</h2><p>Open the offering schedule and choose Add lecture, tutorial or lab group.</p><Link className="button button-secondary" to={offeringDetailPath(offeringId, offeringListPath(params.get('returnTo'), idOf(resource.data.termId)))}>Back to offering</Link></div> : <SlotForm key={`${offeringId}:${slotId || type}`} offering={resource.data} slot={slot} type={type} setup={options.data} />)}
    </ResourceState>
  </ResourceState>;
}

function SlotForm({ offering, slot, type, setup }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const course = courseFor(offering, setup);
  const lectures = offering.slots.filter((record) => record.type === 'Lecture').sort((first, second) => first.groupNumber - second.groupNumber);
  const requiresParentLecture = type !== 'Lecture' && course.lectureHours > 0;
  const missingRequiredLecture = requiresParentLecture && !lectures.length;
  const [form, setForm] = useState(() => {
    const values = slot ? toSlotForm(slot) : emptySlot(type, offering.slots);
    if (requiresParentLecture && lectures.length === 1 && values.lectureGroup === '') values.lectureGroup = lectures[0].groupNumber;
    return values;
  });
  const [baseline, setBaseline] = useState(() => JSON.stringify(form));
  const [busy, setBusy] = useState(false);
  const [requestError, setRequestError] = useState(null);
  const [errors, setErrors] = useState({});
  const submitting = useRef(false);
  const saveAttempt = useRef(0);
  // Ignore stale completions without treating an unmount as cancellation of the write.
  useEffect(() => () => { saveAttempt.current += 1; }, []);
  const formRef = useRef(null);
  const term = typeof offering.termId === 'object' ? offering.termId : setup.terms.find((record) => idOf(record) === idOf(offering.termId));
  const listPath = offeringListPath(params.get('returnTo'), idOf(offering.termId));
  const backPath = offeringDetailPath(idOf(offering), listPath, tabForType(type));
  const assignedCount = slot?.assignedCount ?? 0;
  const componentHours = course[`${type.toLowerCase()}Hours`];

  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    const details = [];
    if (missingRequiredLecture) details.push({ path: 'lectureGroup', message: 'This course has lecture hours. Add a lecture group before saving a tutorial or lab group.' });
    else if (type !== 'Lecture' && (requiresParentLecture || form.lectureGroup !== '') && (form.lectureGroup === '' || !lectures.some((lecture) => Number(lecture.groupNumber) === Number(form.lectureGroup)))) details.push({ path: 'lectureGroup', message: 'Choose an existing parent lecture group.' });
    if (!Number.isInteger(Number(form.groupNumber)) || Number(form.groupNumber) < 1) details.push({ path: 'groupNumber', message: 'Enter a positive whole group number.' });
    if (offering.slots.some((record) => record.type === type && Number(record.groupNumber) === Number(form.groupNumber) && idOf(record) !== idOf(slot))) details.push({ path: 'groupNumber', message: `This ${type.toLowerCase()} group number already exists.` });
    if (!Number.isInteger(Number(form.maxCapacity)) || Number(form.maxCapacity) < Math.max(1, assignedCount)) details.push({ path: 'maxCapacity', message: `Enter a whole capacity of at least ${Math.max(1, assignedCount)}.` });
    form.sessions.forEach((session, index) => {
      if (!session.startTime) details.push({ path: `sessions.${index}.startTime`, message: 'Choose a slot or enter a custom start time.' });
      if (!session.endTime || (session.startTime && session.endTime <= session.startTime)) details.push({ path: `sessions.${index}.endTime`, message: 'End time must be after start time.' });
      if (!session.room.trim()) details.push({ path: `sessions.${index}.room`, message: 'Enter a room.' });
    });
    if (details.length) {
      const error = { message: 'Fix the highlighted fields before saving.', details };
      flushSync(() => { setErrors(fieldErrorsFrom(error)); setRequestError(error); });
      formRef.current.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }
    submitting.current = true;
    const attempt = ++saveAttempt.current;
    setBusy(true);
    setRequestError(null);
    setErrors({});
    try {
      const body = toSlotBody(form);
      if (slot) await updateSlot(user, idOf(offering), idOf(slot), body); else await addSlot(user, idOf(offering), body);
      if (attempt !== saveAttempt.current) return;
      flushSync(() => { setBaseline(JSON.stringify(form)); setBusy(false); });
      navigate(backPath, { replace: true, state: { notice: `${type} group ${body.groupNumber} ${slot ? 'updated' : 'added'}.` } });
    } catch (error) {
      if (attempt !== saveAttempt.current) return;
      flushSync(() => { setErrors(fieldErrorsFrom(error)); setRequestError(error); setBusy(false); });
      formRef.current.querySelector('[aria-invalid="true"]')?.focus();
    } finally { if (attempt === saveAttempt.current) submitting.current = false; }
  }

  return <section className="page-stack offering-workspace">
    <UnsavedChangesGuard dirty={JSON.stringify(form) !== baseline} busy={busy} />
    <PageHeading eyebrow={`${course.code || idOf(offering.courseId)} / ${formatTerm(term || offering.termId)}`} title={`${slot ? 'Edit' : 'New'} ${type.toLowerCase()} group`} description={`${type} type is fixed for this form. ${slot ? 'Assigned counts are read-only; saves preserve publication status.' : 'Add a group number, capacity and each weekly session.'}`} backTo={backPath} backLabel="Back to the offering schedule" />
    <form className="panel offering-form" ref={formRef} onSubmit={submit} noValidate aria-label={`${slot ? 'Edit' : 'Create'} ${type.toLowerCase()} group`}>
      <RequestError error={requestError} />
      {missingRequiredLecture && <div className="notice notice-warning"><p>This course has {course.lectureHours} lecture hours, so every tutorial and lab group needs an existing parent lecture group. Add a lecture group first.</p><Link className="inline-link" to={offeringDetailPath(idOf(offering), listPath, 'schedule')}>Go to the schedule to add a lecture group</Link></div>}
      {typeof componentHours === 'number' && componentHours > 0 && <p className="notice">This course has {componentHours} {type.toLowerCase()} hours. Each {type.toLowerCase()} group needs {formatCount(componentHours / 2, 'weekly session')}, based on 2 course hours per session. The server validates this before publication.</p>}
      <SlotFields value={form} disabled={busy} lectures={lectures} requiresParentLecture={requiresParentLecture} assignedCount={assignedCount} errors={errors} onChange={(value) => { setForm(value); setErrors({}); }} />
      <GroupInstructorPicker type={type} instructors={setup.instructors ?? []} value={form.instructorIds} disabled={busy} errors={errors} onChange={(instructorIds) => { setForm((current) => ({ ...current, instructorIds })); setErrors({}); }} />
      <CoursePreview course={course} />
      <div className="offering-actions offering-actions-end"><Link className="button button-secondary" to={backPath} aria-disabled={busy} onClick={(event) => { if (busy) event.preventDefault(); }}>Cancel</Link><button type="submit" className="button button-primary" disabled={busy || missingRequiredLecture}>{busy ? 'Saving...' : slot ? 'Save group' : 'Create group'}</button></div>
    </form>
  </section>;
}
