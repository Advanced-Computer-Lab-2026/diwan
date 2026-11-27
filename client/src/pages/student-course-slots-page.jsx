import { useEffect, useRef, useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useParams, useSearchParams } from 'react-router-dom';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import UnsavedChangesGuard from '../components/unsaved-changes-guard.jsx';
import { WeeklyGrid } from '../components/weekly-grid.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { safeResultsUrl } from '../services/student-service.js';
import {
  assignStudentCourseSlot, changeStudentCourseSlot, getStudentCourseSlots, removeStudentCourseSlot,
} from '../services/slot-assignment-service.js';
import '../styles/schedule.css';
import '../styles/slot-assignment.css';

const LETTER = { Lecture: 'L', Tutorial: 'T', Lab: 'P' }; // GUC style: L001, T008, P008
const SHORT = { Lecture: 'Lecture', Tutorial: 'Tut', Lab: 'Lab' };
const ACTIONS = {
  assign: { verb: 'Assign', done: 'assigned', icon: Plus, run: assignStudentCourseSlot },
  change: { verb: 'Change', done: 'changed', icon: Pencil, run: changeStudentCourseSlot },
  remove: { verb: 'Remove', done: 'removed', icon: Trash2, run: removeStudentCourseSlot },
};
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

const groupName = (group) => `${group.type ?? 'Unavailable group'} ${group.groupNumber ?? ''}`.trim();
const groupCode = (group) => `${LETTER[group.type] ?? '?'}${String(group.groupNumber ?? 0).padStart(3, '0')}`;
const placeable = (session) => DAYS.includes(session.day) && typeof session.startTime === 'string';
const actionFor = (group) => (group.assigned ? 'remove' : group.currentSlotId === null ? 'assign' : 'change');
const allowed = (group) => group[{ assign: 'canAssign', change: 'canChange', remove: 'canRemove' }[actionFor(group)]];

// /eligible-courses/:studentId/courses/:courseId/slots (reqs 75-78): one course's groups on the weekly calendar
export default function StudentCourseSlotsPage() {
  const { studentId, courseId } = useParams();
  const [params] = useSearchParams();
  const termId = params.get('termId') ?? '';
  // Keep the student-search results link only when the eligible-courses page had one
  const returnTo = params.has('returnTo') ? safeResultsUrl(params.get('returnTo')) : null;
  const { user } = useAuth();
  const { data: loaded, status, error, retry } = useResource(getStudentCourseSlots, [studentId, courseId, termId]);
  const [saved, setSaved] = useState(null);
  const [focusedId, setFocusedId] = useState(null);
  const opener = useRef(null);
  const inspectorHeading = useRef(null);
  const focusInspector = useRef(false);
  const [confirming, setConfirming] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [uncertain, setUncertain] = useState(null);

  // A saved response replaces the loaded one until the next reload
  const data = saved?.loaded === loaded ? saved.data : loaded;
  const course = data?.course;
  const groups = data?.groups ?? [];
  const requiredGroups = (course?.requiredTypes ?? []).map((type) => ({
    type, assigned: groups.filter((group) => group.type === type && group.assigned),
  }));
  const focused = groups.find(({ id }) => id === focusedId) ?? null;
  const locked = saving || Boolean(uncertain);
  const backQuery = new URLSearchParams({ termId, ...(returnTo ? { returnTo } : {}) });
  const backTo = `/eligible-courses/${encodeURIComponent(studentId)}?${backQuery}`;

  function closeInspector() {
    setFocusedId(null);
    opener.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (focusedId && focusInspector.current) inspectorHeading.current?.focus({ preventScroll: true });
  }, [focusedId]);

  useEffect(() => {
    if (!focusedId || confirming) return;
    function onEscape(event) {
      if (event.key === 'Escape') closeInspector();
    }
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, [focusedId, confirming]);

  const boxes = groups.flatMap((group) => group.sessions.filter(placeable).map((session, index) => ({
    key: `${group.id}-${index}`,
    day: session.day,
    startTime: session.startTime,
    group: groupCode(group),
    course: `${course.code ?? course.id} ${SHORT[group.type] ?? ''}`.trim(),
    room: session.room ?? 'Not available',
    state: group.assigned ? 'selected' : allowed(group) ? (group.type ?? 'plain').toLowerCase() : 'blocked',
    assigned: group.assigned,
    inspected: group.id === focusedId,
    inspectorId: 'slot-group-details',
    onClick: (event) => {
      opener.current = event.currentTarget;
      focusInspector.current = event.detail === 0;
      setFocusedId(group.id === focusedId ? null : group.id);
      setMessage(null);
    },
  })));
  const unplaced = groups.filter((group) => !group.sessions.some(placeable));

  async function confirmAction() {
    const { group, action } = confirming;
    setSaving(true);
    try {
      const updated = await ACTIONS[action].run(user, studentId, course.id, {
        termId, version: data.workspace.draft.version, slotId: group.id, definitionToken: group.definitionToken,
        ...(action === 'change' ? { currentSlotId: group.currentSlotId } : {}),
      });
      setSaved({ loaded, data: updated });
      setMessage(`${course.code ?? course.id} ${groupName(group)} ${ACTIONS[action].done}. The draft is saved; assign or change the other groups next.`);
      setConfirming(null);
      // The success message is at the top of the page, so bring it into view
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (cause) {
      // The server may still have saved it, so changes stay locked until the slots are reloaded
      if (!cause.status || cause.status >= 500) {
        setUncertain(cause.message || 'The slot change could not be confirmed.');
        setConfirming(null);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else throw cause;
    } finally {
      setSaving(false);
    }
  }

  function reload() {
    setUncertain(null);
    setSaved(null);
    setMessage(null);
    retry();
  }

  return (
    <section className="page-stack slot-assignment-page" aria-label="Course slots">
      <UnsavedChangesGuard dirty={false} busy={saving} />
      <PageHeading
        eyebrow="Advising system"
        title={course ? `Slots for ${course.code ?? course.id}` : 'Course slots'}
        description={course && <span className="slot-assignment-context">
          <strong>{data.workspace.student.fullName ?? 'Not available'}</strong>
          <span>{data.workspace.student.studentId}</span>
          <span>{data.workspace.term.season} {data.workspace.term.academicYear}</span>
        </span>}
        backTo={backTo}
        backLabel="Back to eligible courses"
      />
      {message && <div className="notice" role="status">{message}</div>}
      {uncertain && (
        <div className="notice notice-warning" role="alert">
          <p>{uncertain}</p>
          <p>The server may already have saved this change. Reload the slots before making another change.</p>
          <button type="button" className="button button-secondary" onClick={reload}>Reload slots</button>
        </div>
      )}
      <ResourceState status={saved ? 'success' : status} error={error} onRetry={retry}>
        {course && (
          <>
            <section className="panel slot-assignment-summary" aria-labelledby="slot-summary-heading">
              <h2 id="slot-summary-heading">Assigned groups</h2>
              {requiredGroups.length === 0 && <p className="muted">No groups required.</p>}
              <dl>
                {requiredGroups.map(({ type, assigned }) => (
                  <div className="detail-item" key={type}>
                    <dt className={assigned.length ? 'sr-only' : 'detail-label'}>{type}</dt>
                    <dd>{assigned.length > 0 && <Check size={14} aria-hidden="true" />}{assigned.length ? assigned.map(groupName).join(', ') : 'Not assigned'}</dd>
                  </div>
                ))}
              </dl>
              {course.selected && requiredGroups.some(({ assigned }) => !assigned.length) && <p className="muted">An incomplete schedule stays a draft.</p>}
            </section>
            <div className="slot-assignment-workspace">
              <section className="panel" aria-labelledby="slot-calendar-heading">
                <div className="panel-header">
                  <h2 id="slot-calendar-heading">{course.name ?? 'Unavailable course'}: weekly groups</h2>
                  <span className="muted">{groups.length} groups</span>
                </div>
                {!course.selected && <div className="notice">Preview only. Add this course to the draft from the eligible courses before assigning its groups.</div>}
                {data.blockingReasons.length > 0 && <ul className="slot-assignment-reasons">{data.blockingReasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
                <WeeklyGrid boxes={boxes} caption={`Weekly groups of ${course.code ?? course.id}`} />
                <div className="schedule-legend slot-assignment-legend" aria-hidden="true">
                  <span className="legend-assigned"><Check size={14} aria-hidden="true" /> Assigned</span>
                  <span className="legend-inspected">Inspecting</span>
                  <span className="legend-lecture">Lecture</span>
                  <span className="legend-tutorial">Tutorial</span>
                  <span className="legend-lab">Lab</span>
                  <span className="legend-blocked">Not available</span>
                </div>
                {unplaced.length > 0 && <p className="muted">Not on the calendar (no valid sessions): {unplaced.map(groupName).join(', ')}.</p>}
              </section>

              <section id="slot-group-details" className="panel slot-assignment-inspector" aria-labelledby="slot-group-heading">
                <div className="panel-header">
                  <h2 id="slot-group-heading" ref={inspectorHeading} tabIndex={-1}>{focused ? groupName(focused) : 'Choose a group'}</h2>
                  {focused && <button type="button" className="button button-quiet" aria-label="Close group details" onClick={closeInspector}><X size={16} aria-hidden="true" /></button>}
                </div>
                {focused ? <GroupDetails group={focused} groups={groups} course={course} locked={locked}
                  onAction={(action) => setConfirming({ group: focused, action })} />
                  : <p className="muted">Click a box on the calendar to see the group’s seats and weekly sessions.</p>}
              </section>
            </div>
          </>
        )}
      </ResourceState>
      {confirming && (
        <ConfirmationDialog
          open
          title={`${ACTIONS[confirming.action].verb} this group?`}
          confirmLabel={`${ACTIONS[confirming.action].verb} group`}
          tone={confirming.action === 'remove' ? 'danger' : 'primary'}
          busy={saving}
          onCancel={() => setConfirming(null)}
          onConfirm={confirmAction}
        >
          <p>
            {ACTIONS[confirming.action].verb} <span className="course-code">{course.code ?? course.id}</span> {groupName(confirming.group)}, with all its weekly sessions?
          </p>
          <p>
            {confirming.action === 'remove' ? 'Its seat is released and the course stays in the draft.'
              : confirming.action === 'change' ? `This replaces ${groupName(groups.find(({ id }) => id === confirming.group.currentSlotId) ?? { type: confirming.group.type })} and releases its seat.`
                : 'This takes one seat in the group.'} The change saves immediately; the other groups stay as they are.
          </p>
        </ConfirmationDialog>
      )}
    </section>
  );
}

// The clicked group: its sessions, seats, why it is blocked, and its one action
function GroupDetails({ group, groups, course, locked, onAction }) {
  const action = actionFor(group);
  const { verb, icon: Icon } = ACTIONS[action];
  const current = groups.find(({ id }) => id === group.currentSlotId);
  // An assigned group's only action is removal, so only removal reasons apply to it
  const reasons = [...new Set(group.assigned ? group.removalBlockingReasons : group.blockingReasons)];
  const label = action === 'change' ? `Change to ${groupName(group)}` : `${verb} ${groupName(group)}`;

  return (
    <>
      <dl className="detail-grid">
        <div className="detail-item"><dt className="detail-label">Status</dt><dd className="detail-value">{group.assigned ? 'Assigned' : current ? `Not assigned (has ${groupName(current)})` : 'Not assigned'}</dd></div>
        <div className="detail-item"><dt className="detail-label">Remaining seats</dt><dd className="detail-value">{group.remainingCapacity ?? 'Not available'} of {group.maxCapacity ?? 'Not available'}</dd></div>
        <div className="detail-item"><dt className="detail-label">Lecture group</dt><dd className="detail-value">{group.lectureGroup !== null ? `Belongs to Lecture ${group.lectureGroup}` : group.type === 'Lecture' ? 'This is a lecture' : 'None'}</dd></div>
        <div className="detail-item"><dt className="detail-label">Weekly sessions</dt><dd className="detail-value">
          {group.sessions.length === 0 ? 'Not available' : (
            <ul className="slot-assignment-sessions">
              {group.sessions.map((session, index) => <li key={index}>{session.day ?? 'Not available'} <time>{session.startTime ?? '?'}</time>–<time>{session.endTime ?? '?'}</time>, {session.room ?? 'Not available'}</li>)}
            </ul>
          )}
        </dd></div>
      </dl>
      {reasons.length > 0 && (
        <div className="notice notice-warning" id="slot-action-reasons">
          <p>{group.assigned ? 'This group cannot be removed right now:' : 'This group cannot be assigned right now:'}</p>
          <ul className="slot-assignment-reasons">{reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
        </div>
      )}
      <div className="button-row">
        <button type="button" className={`button ${action === 'remove' ? 'button-secondary' : 'button-primary'}`}
          aria-describedby={reasons.length ? 'slot-action-reasons' : undefined}
          disabled={locked || !allowed(group) || (!course.selected && action !== 'remove')} onClick={() => onAction(action)}>
          <Icon size={16} aria-hidden="true" />{label}
        </button>
      </div>
    </>
  );
}
