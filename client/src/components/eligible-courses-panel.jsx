import { useEffect, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { DataTable } from './data-table.jsx';
import ConfirmationDialog from './confirmation-dialog.jsx';
import { ResourceState } from './resource-state.jsx';
import { StatusBadge } from './status-badge.jsx';
import SlotAssignmentPanel, { sameSlotWorkspace } from './slot-assignment-panel.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { addStudentDraftCourse, getStudentEligibleCourses, removeStudentDraftCourse } from '../services/eligible-course-service.js';
import { ApiError } from '../services/api.js';
import { assignStudentCourseSlot, changeStudentCourseSlot, removeStudentCourseSlot } from '../services/slot-assignment-service.js';
import { formatCreditHours, formatDateTime } from '../utils/format.js';
import '../styles/eligible-courses.css';

const TYPE_LABELS = { core: 'Core', huma: 'Humanities', elective: 'Elective' };
const columns = [
  { key: 'code', label: 'Code' },
  { key: 'name', label: 'Course' },
  { key: 'creditHours', label: 'Credit hours' },
  { key: 'type', label: 'Type', render: (course) => TYPE_LABELS[course.type] },
  { key: 'plannedSemester', label: 'Planned semester' },
  { key: 'prerequisites', label: 'Prerequisites', render: (course) => course.prerequisites.length
    ? course.prerequisites.map((prerequisite) => `${prerequisite.code} - ${prerequisite.name}`).join(', ') : 'None' },
  { key: 'selected', label: 'Status', render: (course) => course.selected ? 'Selected in schedule' : 'Eligible' },
  { key: 'requiresExtraHours', label: 'Extra hours', render: (course) => course.requiresExtraHours ? 'Approval and settlement required' : 'Subject to hour allowance' },
];

export default function EligibleCoursesPanel({ studentId, termId, onPendingChange }) {
  const { user } = useAuth();
  const { data: resource, status, error, retry } = useResource(getStudentEligibleCourses, [studentId, termId]);
  const [savedData, setSavedData] = useState(null);
  const [saving, setSaving] = useState(null);
  const [removingCourse, setRemovingCourse] = useState(null);
  const [failure, setFailure] = useState(null);
  const [success, setSuccess] = useState('');
  const [slotPreview, setSlotPreview] = useState(null);
  const pending = useRef(null);
  const data = savedData?.resource === resource ? savedData.data : resource;
  // A failed write may have committed. Only an explicitly requested, successful read unlocks changes.
  const needsReload = Boolean(failure && (!failure.reloadRequested || status !== 'success' || failure.resource === resource));

  useEffect(() => () => {
    pending.current?.abort();
    onPendingChange?.(false);
  }, [onPendingChange]);

  async function changeCourse(course, action) {
    if (pending.current || needsReload || (action === 'add'
      ? !data?.draft.canAdd || !course.canAdd || course.selected
      : !data?.draft.canRemove || !course.canRemove || course.mandatory !== false)) return;
    const controller = new AbortController();
    pending.current = controller;
    setSaving({ action, courseId: course.id });
    onPendingChange?.(true);
    setSuccess('');
    try {
      const mutate = action === 'add' ? addStudentDraftCourse : removeStudentDraftCourse;
      const updated = await mutate(user, studentId, {
        termId, courseId: course.id, version: data.draft.version,
      }, { signal: controller.signal });
      if (!controller.signal.aborted) {
        setSavedData({ resource, data: updated });
        setSlotPreview(null);
        setFailure(null);
        setSuccess(`${course.code ?? course.id} ${action === 'add' ? 'added to' : 'removed from'} the draft.`);
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setSlotPreview(null);
        setFailure({ message: cause.message || 'The course change could not be confirmed.', resource, reloadRequested: false });
      }
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null;
        setSaving(null);
        setRemovingCourse(null);
        onPendingChange?.(false);
      }
    }
  }

  function confirmRemoval(course) {
    if (pending.current || needsReload || !data.draft.canRemove || !course.canRemove || course.mandatory !== false) return;
    setRemovingCourse(course);
  }

  function previewSlots(course) {
    if (pending.current || needsReload || slotPreview?.courseId === course.id) return;
    setSlotPreview({ courseId: course.id });
    setRemovingCourse(null);
  }

  function staleSlots() {
    setFailure({ message: 'The slot preview uses a different draft revision. Reload courses before making changes.', resource, reloadRequested: false });
  }

  async function changeSlot(view, group, action) {
    const capability = { assign: 'canAssign', change: 'canChange', remove: 'canRemove' }[action];
    if (pending.current || needsReload || !capability || !group[capability] || !view.course.selected
      || slotPreview?.courseId !== view.course.id) return;
    if (!sameSlotWorkspace(view.workspace, data)) { staleSlots(); return; }
    const controller = new AbortController();
    pending.current = controller;
    setSaving({ action: `slot-${action}`, courseId: view.course.id });
    onPendingChange?.(true);
    setSuccess('');
    try {
      const mutate = { assign: assignStudentCourseSlot, change: changeStudentCourseSlot, remove: removeStudentCourseSlot }[action];
      const updated = await mutate(user, studentId, view.course.id, {
        termId, version: data.draft.version, slotId: group.id, definitionToken: group.definitionToken,
        ...(action === 'change' ? { currentSlotId: group.currentSlotId } : {}),
      }, { signal: controller.signal });
      const expectedAssignments = view.groups.filter((item) => item.assigned && item.id !== (action === 'change' ? group.currentSlotId : group.id)).map(({ id }) => id);
      if (action !== 'remove') expectedAssignments.push(group.id);
      if (JSON.stringify(expectedAssignments.sort()) !== JSON.stringify(updated.groups.filter((item) => item.assigned).map(({ id }) => id).sort())
        || updated.groups.find(({ id }) => id === group.id)?.type !== group.type
        || updated.workspace.draft.id !== data.draft.id || updated.workspace.draft.lastSavedAt === null
        || JSON.stringify(data.selectedCourses.map(({ id }) => id).sort()) !== JSON.stringify(updated.workspace.selectedCourses.map(({ id }) => id).sort())) {
        throw new ApiError('The server returned an inconsistent slot change. Reload courses to confirm the saved draft.', 502);
      }
      if (!controller.signal.aborted) {
        setSavedData({ resource, data: updated.workspace });
        setSlotPreview({ courseId: view.course.id, result: updated });
        setFailure(null);
        setSuccess(`${view.course.code ?? view.course.id} ${group.type} ${group.groupNumber} ${action === 'assign' ? 'assigned' : action === 'change' ? 'changed' : 'removed'}; the draft is saved and other components can be edited.`);
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setSlotPreview(null);
        setFailure({ message: cause.message || 'The slot change could not be confirmed.', resource, reloadRequested: false });
      }
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null;
        setSaving(null);
        setRemovingCourse(null);
        onPendingChange?.(false);
      }
    }
  }

  function reload() {
    if (pending.current || status === 'loading') return;
    setFailure((current) => current && { ...current, reloadRequested: true });
    setSlotPreview(null);
    setSuccess('');
    retry();
  }

  const actionColumns = [...columns, { key: 'actions', label: 'Actions', render: (course) => course.selected ? 'Already selected' : <>
    <button type="button" className="button button-quiet slot-assignment-preview" aria-label={`Preview slots for ${course.code}`} title={`Preview slots for ${course.code}`}
      disabled={Boolean(saving) || needsReload} onClick={() => previewSlots(course)}><CalendarDays size={15} aria-hidden="true" /></button>
    <button type="button" className="button button-primary" aria-label={`Add ${course.code} to draft`}
      disabled={!course.canAdd || !data.draft.canAdd || Boolean(saving) || needsReload} aria-busy={saving?.action === 'add' && saving.courseId === course.id} onClick={() => changeCourse(course, 'add')}>{saving?.action === 'add' && saving.courseId === course.id ? 'Adding...' : 'Add to draft'}</button>
    {course.blockingReasons.some((reason) => !data.draft.blockingReasons.includes(reason)) && <ul>{course.blockingReasons.filter((reason) => !data.draft.blockingReasons.includes(reason)).map((reason, index) => <li key={index}>{reason}</li>)}</ul>}
  </> }];

  const selectedColumns = [
    { key: 'code', label: 'Code', render: (course) => course.code ?? course.id },
    { key: 'name', label: 'Course', render: (course) => course.name ?? 'Unavailable course' },
    { key: 'creditHours', label: 'Credit hours', render: (course) => course.creditHours ?? 'Unavailable' },
    { key: 'mandatory', label: 'Classification', render: (course) => course.mandatory === null ? 'Undetermined' : course.mandatory ? 'Protected' : 'Non-mandatory' },
    { key: 'assignedSlotCount', label: 'Assigned slots' },
    { key: 'actions', label: 'Actions', render: (course) => <>
      <button type="button" className="button button-secondary" aria-label={`Remove ${course.code ?? course.id} from draft`}
        disabled={!course.canRemove || !data.draft.canRemove || course.mandatory !== false || Boolean(saving) || needsReload}
        aria-busy={saving?.action === 'remove' && saving.courseId === course.id}
        onClick={() => confirmRemoval(course)}>{saving?.action === 'remove' && saving.courseId === course.id ? 'Removing...' : 'Remove'}</button>
      <button type="button" className="button button-quiet slot-assignment-preview" aria-label={`Preview slots for ${course.code ?? course.id}`} title={`Preview slots for ${course.code ?? course.id}`}
        disabled={Boolean(saving) || needsReload} onClick={() => previewSlots(course)}><CalendarDays size={15} aria-hidden="true" /></button>
      {course.blockingReasons.some((reason) => !data.draft.removalBlockingReasons.includes(reason)) && <ul>{course.blockingReasons.filter((reason) => !data.draft.removalBlockingReasons.includes(reason)).map((reason, index) => <li key={index}>{reason}</li>)}</ul>}
    </> },
  ];

  return <>
    {needsReload && <div className="notice notice-warning" role="alert">
      <p>{failure.message}</p>
      <p>Save unconfirmed. The server may already have applied this change. Reload courses before making another change; the request will not be replayed.</p>
      <button type="button" className="button button-secondary" disabled={status === 'loading'} onClick={reload}>Reload courses</button>
    </div>}
    <ResourceState status={status} error={error} onRetry={needsReload ? undefined : retry}>
    {data && <>
      <section className="panel">
        <p className="eyebrow">Student {data.student.studentId}</p><h2>{data.student.fullName}</h2>
        <dl className="detail-grid student-details">
          <div className="detail-item"><dt className="detail-label">Major</dt><dd className="detail-value">{data.student.major ?? 'Undeclared'}</dd></div>
          <div className="detail-item"><dt className="detail-label">Recorded semester</dt><dd className="detail-value">{data.student.currentSemester ?? 'Not available'}</dd></div>
          <div className="detail-item"><dt className="detail-label">Selected term</dt><dd className="detail-value">{data.term.season} {data.term.academicYear}</dd></div>
        </dl>
      </section>
      <section className="panel" aria-label="Draft course addition">
        <h2>Draft course addition</h2>
        <dl className="detail-grid student-details">
          <div className="detail-item"><dt className="detail-label">Schedule status</dt><dd className="detail-value">{data.draft.status ? <StatusBadge status={data.draft.status} /> : 'No existing draft'}</dd></div>
          {Object.entries({ selectedCreditHours: 'Selected credit hours', allowedCreditHours: 'Allowed standard credit hours', extraCreditHoursRequired: 'Extra credit hours required', activatedExtraCreditHours: 'Activated extra credit hours', remainingCreditHours: 'Remaining standard credit hours' }).map(([key, label]) => <div className="detail-item" key={key}><dt className="detail-label">{label}</dt><dd className="detail-value">{data.draft[key] === null ? 'Not available' : formatCreditHours(data.draft[key])}</dd></div>)}
        </dl>
        <p className="muted" aria-live="polite">Changes are saved automatically. {saving ? 'Saving...' : needsReload ? 'Save unconfirmed. Reload courses to confirm the saved draft.' : data.draft.id === null ? 'No saved draft.' : <>
          Saved. Last saved: {data.draft.lastSavedAt === null ? 'Not available' : <time dateTime={data.draft.lastSavedAt}>{formatDateTime(data.draft.lastSavedAt)}</time>}. Revision: {data.draft.version ?? 'Not available'}.
        </>}</p>
        <p className="muted">Use Back to student details to find Saved drafts and continue this student's exact term later.</p>
        <p className="muted">Hour values are supplied by the server for this term. Standard hours exclude activated extra hours. Required extra hours are not an activated or usable allowance.</p>
        {data.draft.extraHoursUnavailableReason && <p className="muted">{data.draft.extraHoursUnavailableReason}</p>}
        {data.draft.extraCreditHoursRequired > 0 && !data.bachelorProjectSelected && <div className="notice notice-warning">
          <p>This selection requires {formatCreditHours(data.draft.extraCreditHoursRequired)} beyond the standard allowance. Remaining standard hours do not include this shortfall; extra hours require approval and successful payment or confirmed installment deferral.</p>
        </div>}
        {data.draft.blockingReasons.length > 0 && <div className="notice">
          <h3>Adding courses is unavailable</h3>
          <ul>{data.draft.blockingReasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>
        </div>}
        {data.draft.removalBlockingReasons.length > 0 && <div className="notice">
          <h3>Removing courses is unavailable</h3>
          <ul>{data.draft.removalBlockingReasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>
        </div>}
      </section>
      {/* Stays on screen while scrolling the course lists, so every add or remove shows its effect */}
      <section className="panel eligible-courses-hours" aria-label="Credit-hour summary">
        <dl>
          {Object.entries({ selectedCreditHours: 'Selected', allowedCreditHours: 'Allowed', remainingCreditHours: 'Remaining', extraCreditHoursRequired: 'Extra required' }).map(([key, label]) => (
            <div key={key} className={key === 'extraCreditHoursRequired' && data.draft[key] > 0 ? 'eligible-courses-hours-over' : undefined}>
              <dt>{label}</dt><dd>{data.draft[key] === null ? 'Not available' : formatCreditHours(data.draft[key])}</dd>
            </div>
          ))}
        </dl>
        <p className="eligible-courses-hours-status" role="status">{saving ? 'Saving...' : success}</p>
      </section>
      <section className="panel">
        <div className="panel-header"><h2>Selected courses</h2></div>
        {data.selectionIssues.length > 0 && <div className="notice"><ul>{data.selectionIssues.map((reason, index) => <li key={index}>{reason}</li>)}</ul></div>}
        {data.selectedCourses.length > 0 ? <DataTable columns={selectedColumns} rows={data.selectedCourses} caption="Selected courses" />
          : <p className="muted">No selected courses.</p>}
      </section>
      {data.bachelorProjectSelected && <div className="notice">
        <p>The bachelor project is selected. Accompanying courses require extra-hours approval and successful payment or confirmed installment deferral, even below the standard allowance. All accompanying course hours require extra hours. Listing a course here does not activate it.</p>
      </div>}
      {data.unavailableReasons.length > 0 ? <section className="panel" role="status">
        <h2>Eligibility unavailable</h2>
        <p>The student record or existing selections prevent an eligible-course list.</p>
        <ul>{data.unavailableReasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>
      </section> : <section className="panel">
        <div className="panel-header"><h2>Other eligible courses</h2></div>
        <DataTable columns={actionColumns} rows={data.courses} caption="Other eligible courses"
          emptyTitle="No eligible courses" emptyDescription="No other courses meet the eligibility rules for this student and selected term." />
      </section>}
      {slotPreview && <SlotAssignmentPanel key={slotPreview.courseId} studentId={studentId} termId={termId} courseId={slotPreview.courseId}
        workspace={data} savedResponse={slotPreview.result} busy={Boolean(saving)} locked={needsReload} onStale={staleSlots}
        isPending={() => Boolean(pending.current)} onClose={() => { if (!pending.current) setSlotPreview(null); }} onMutate={changeSlot} />}
    </>}
    </ResourceState>
    {removingCourse && <ConfirmationDialog open title="Remove course from draft?" confirmLabel="Remove course"
      busy={Boolean(saving)} onCancel={() => setRemovingCourse(null)} onConfirm={() => changeCourse(removingCourse, 'remove')}>
      <p>Remove {removingCourse.code ?? removingCourse.id} - {removingCourse.name ?? 'Unavailable course'} from this draft?</p>
      {removingCourse.assignedSlotCount > 0 && <p>This removes its lecture/tutorial/lab slots and releases seats.</p>}
    </ConfirmationDialog>}
  </>;
}
