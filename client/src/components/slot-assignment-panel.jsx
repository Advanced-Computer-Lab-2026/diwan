import { useEffect, useEffectEvent, useState } from 'react';
import { ArrowLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import ConfirmationDialog from './confirmation-dialog.jsx';
import { DataTable } from './data-table.jsx';
import { ResourceState } from './resource-state.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getStudentCourseSlots } from '../services/slot-assignment-service.js';
import '../styles/slot-assignment.css';

const ACTIONS = { assign: 'Assign', change: 'Change', remove: 'Remove' };
const ICONS = { assign: Plus, change: Pencil, remove: Trash2 };
const sessionText = (value) => typeof value === 'string' && value.trim() ? value : 'Not available';

export function sameSlotWorkspace(left, right) {
  return left.draft.id === right.draft.id && left.draft.version === right.draft.version
    && left.draft.status === right.draft.status && left.draft.lastSavedAt === right.draft.lastSavedAt
    && JSON.stringify(left.selectedCourses.map(({ id, assignedSlotCount }) => [id, assignedSlotCount]).sort())
      === JSON.stringify(right.selectedCourses.map(({ id, assignedSlotCount }) => [id, assignedSlotCount]).sort());
}

// Req 75-78: this is a sibling of the course panels, never a second workspace or a staged batch.
export default function SlotAssignmentPanel({ studentId, termId, courseId, workspace, savedResponse, busy, locked, isPending, onClose, onStale, onMutate }) {
  const { data: resource, status, error, retry } = useResource(getStudentCourseSlots, [studentId, courseId, termId]);
  const [confirmation, setConfirmation] = useState(null);
  const data = savedResponse ?? resource;
  const stale = Boolean(data && !sameSlotWorkspace(data.workspace, workspace));
  const disabled = busy || locked || stale;
  const reportStale = useEffectEvent(onStale);

  useEffect(() => {
    if (stale && !busy) reportStale();
  }, [stale, busy]);

  const columns = [
    { key: 'group', label: 'Group', render: (group) => <><strong>{group.type ?? 'Not available'} {group.groupNumber ?? 'Not available'}</strong><div>{group.assigned ? 'Assigned' : 'Not assigned'}</div></> },
    { key: 'sessions', label: 'Whole weekly group', render: (group) => group.sessions.length === 0 ? 'Not available' : <ul className="slot-assignment-sessions">{group.sessions.map((session, index) => <li key={index}>{sessionText(session.day)} <time>{sessionText(session.startTime)}</time> to <time>{sessionText(session.endTime)}</time>, {sessionText(session.room)}</li>)}</ul> },
    { key: 'parent', label: 'Lecture requirement', render: (group) => group.lectureGroup !== null ? `Requires Lecture ${group.lectureGroup}`
      : group.type === null || (group.type !== 'Lecture' && data.course.requiredTypes.includes('Lecture')) ? 'Not available' : 'No parent lecture required' },
    { key: 'capacity', label: 'Live remaining seats', render: (group) => <><strong>{group.remainingCapacity ?? 'Not available'}</strong><div className="muted">Capacity: {group.maxCapacity ?? 'Not available'}; assigned: {group.assignedCount ?? 'Not available'}</div></> },
    { key: 'actions', label: 'Actions and reasons', render: (group) => {
      const action = group.assigned ? 'remove' : group.currentSlotId === null ? 'assign' : 'change';
      const allowed = group[{ assign: 'canAssign', change: 'canChange', remove: 'canRemove' }[action]];
      const Icon = ICONS[action];
      const blocking = [...new Set([...group.blockingReasons, ...(group.assigned ? group.removalBlockingReasons : [])])];
      return <><button type="button" className="button button-quiet" disabled={disabled || !allowed || (!data.course.selected && action !== 'remove')}
        aria-label={`${ACTIONS[action]} ${group.type ?? 'Not available'} ${group.groupNumber ?? 'Not available'}`} onClick={() => { if (!disabled && !isPending() && allowed) setConfirmation({ group, action }); }}>
        <Icon size={15} aria-hidden="true" />{ACTIONS[action]} group
      </button>{blocking.length > 0 && <ul className="slot-assignment-reasons">{blocking.map((reason) => <li key={reason}>{reason}</li>)}</ul>}</>;
    } },
  ];

  async function confirm() {
    if (disabled || !confirmation) return;
    await onMutate(data, confirmation.group, confirmation.action);
    setConfirmation(null);
  }

  return <div className="slot-assignment-stack">
    <section className="panel">
      <div className="panel-header slot-assignment-heading"><h2>Course slots{data && <>: <span className="course-code">{data.course.code ?? data.course.id}</span></>}</h2>
        <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}><ArrowLeft size={16} aria-hidden="true" />Back to courses</button></div>
      <p>Assign, change or remove one component at a time. Every session belongs to the same weekly group; no dependent groups are removed automatically.</p>
      <p className="muted">Remove dependent tutorial and lab groups before changing or removing their lecture. Removing a slot keeps its course selected; an incomplete schedule can remain a Draft.</p>
    </section>
    <ResourceState status={savedResponse ? 'success' : status} error={error} onRetry={disabled ? undefined : retry}>
      {data && <section className="panel" aria-label="Course slot groups">
        <h3>{data.course.name ?? 'Not available'}</h3>
        <p>Required components: {data.course.requiredTypes.join(', ') || 'None'}.</p>
        {!data.course.selected && <div className="notice">Preview only. Add this course explicitly from the eligible courses before assigning slots; previewing does not add it or create a draft.</div>}
        {!data.transactionsSupported && <div className="notice">Slot changes are read-only on this server. MongoDB transactions require a replica set.</div>}
        {stale && <div className="form-error" role="alert">The slot preview uses a different draft revision. Reload courses before making changes.</div>}
        {data.blockingReasons.length > 0 && <ul className="slot-assignment-reasons">{data.blockingReasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
        <DataTable columns={columns} rows={data.groups} caption="Course slot groups"
          emptyTitle="No slot groups yet" emptyDescription="Groups appear when slots are available for this course in the selected term." />
      </section>}
    </ResourceState>
    {confirmation && <ConfirmationDialog open title={`${ACTIONS[confirmation.action]} this group?`} confirmLabel={`${ACTIONS[confirmation.action]} group`}
      tone={confirmation.action === 'remove' ? 'danger' : 'primary'} busy={busy || locked || stale}
      onCancel={() => setConfirmation(null)} onConfirm={confirm}>
      <p>{ACTIONS[confirmation.action]} <span className="course-code">{data.course.code ?? data.course.id}</span> {confirmation.group.type} {confirmation.group.groupNumber}, including all its weekly sessions?</p>
      <p>{confirmation.action === 'remove' ? 'Its seat will be released and the course stays selected.' : confirmation.action === 'change'
        ? `This replaces only the current ${confirmation.group.type} group (${confirmation.group.currentSlotId}) and releases its seat.`
        : 'This assigns only this component and takes one seat.'} The change saves immediately and cannot be undone by closing this panel; other components stay unchanged.</p>
    </ConfirmationDialog>}
  </div>;
}
