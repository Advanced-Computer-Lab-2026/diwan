import { useRef, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import { ConfirmationDialog } from '../components/confirmation-dialog.jsx';
import { CoursePreview, OFFERING_TABS, PublicationReadiness, RequestError, courseFor, formatGroups, formatTerm, idOf, offeringDetailPath, offeringListPath, offeringTab } from '../components/course-offering-forms.jsx';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { WeeklyGrid } from '../components/weekly-grid.jsx';
import { formatTimeRange } from '../config/guc-slots.js';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { SLOT_DAYS, SLOT_TYPES, deleteCourseOffering, deleteSlot, getCourseOffering, getOfferingSetup, setPublication } from '../services/course-offering-service.js';
import { findOfferingClashes, offeringScheduleBoxes, sortGroups } from '../utils/offering-schedule.js';
import { formatCount } from '../utils/format.js';
import '../styles/course-offerings.css';

const GROUP_TYPES = [{ value: '', label: 'All types' }, ...SLOT_TYPES.map((type) => ({ value: type, label: type }))];
const SESSION_DAYS = [{ value: '', label: 'All days' }, ...SLOT_DAYS.map((day) => ({ value: day, label: day }))];

export default function CourseOfferingDetailPage() {
  const { user } = useAuth();
  const { offeringId } = useParams();
  return user?.role === 'administrator' ? <OfferingDetail key={offeringId} /> : <ResourceState status="error" error={{ status: 403, message: 'Only administrators can manage course offerings.' }} />;
}

function OfferingDetail() {
  const { offeringId } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const resource = useResource(getCourseOffering, [offeringId]);
  const options = useResource(getOfferingSetup);
  const [saved, setSaved] = useState(null);
  const [notice, setNotice] = useState(location.state?.notice || '');
  const [confirmation, setConfirmation] = useState(null);
  const [requestError, setRequestError] = useState(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const offering = saved?._id === offeringId ? saved : resource.data;
  const course = offering ? courseFor(offering, options.data) : null;
  const term = typeof offering?.termId === 'object' ? offering.termId : options.data?.terms.find((record) => idOf(record) === idOf(offering?.termId));
  const listPath = offeringListPath(params.get('returnTo'), idOf(offering?.termId));
  const tab = offeringTab(params.get('tab'));
  const groupType = SLOT_TYPES.includes(params.get('groupType')) ? params.get('groupType') : '';
  const day = SLOT_DAYS.includes(params.get('day')) ? params.get('day') : '';
  const filtered = Boolean(groupType || day);
  const groupRows = sortGroups(offering?.slots ?? []).filter((slot) => (!groupType || slot.type === groupType)
    && (!day || slot.sessions.some((session) => session.day === day)));
  const calendarGroups = day ? groupRows.map((slot) => ({ ...slot, sessions: slot.sessions.filter((session) => session.day === day) })) : groupRows;
  const clashes = findOfferingClashes(offering?.slots ?? []);
  const clashingIds = new Set(clashes.flatMap((clash) => [clash.slotId, clash.lectureId]));
  const instructors = offering?.instructorIds?.map((instructor) => instructor.fullName || options.data?.instructors.find((record) => idOf(record) === idOf(instructor))?.fullName || idOf(instructor)).join(', ') || 'None selected';

  function changeScheduleFilter(key, value) {
    const next = new URLSearchParams(params);
    if (key && value) next.set(key, value);
    else if (key) next.delete(key);
    else ['groupType', 'day'].forEach((field) => next.delete(field));
    setParams(next, { replace: true });
  }

  function confirm(action, slot = null) { setRequestError(null); setConfirmation({ action, slot }); }
  async function performAction() {
    if (!confirmation || !offering || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setRequestError(null);
    try {
      if (confirmation.action === 'delete-offering') {
        await deleteCourseOffering(user, offeringId);
        navigate(listPath, { replace: true });
      } else if (confirmation.action === 'delete-group') {
        await deleteSlot(user, offeringId, idOf(confirmation.slot));
        setSaved({ ...offering, publicationReadiness: undefined, slots: offering.slots.filter((slot) => idOf(slot) !== idOf(confirmation.slot)) });
        setNotice(`${confirmation.slot.type} group ${confirmation.slot.groupNumber} deleted.`);
      } else {
        const publish = confirmation.action === 'publish';
        const result = await setPublication(user, { termId: idOf(offering.termId), publish, offeringIds: [idOf(offering)] });
        setSaved({ ...offering, isPublished: publish });
        setNotice(result.message);
      }
      setConfirmation(null);
    } catch (error) { setRequestError(error); }
    finally { submitting.current = false; setBusy(false); }
  }

  const columns = [
    { key: 'group', label: 'Group', render: (slot) => <><strong>{slot.type} group {slot.groupNumber}</strong>{slot.type !== 'Lecture' && <div className="muted">{slot.lectureGroup != null ? `With Lecture group ${slot.lectureGroup}` : 'No paired lecture group'}</div>}{clashingIds.has(idOf(slot)) && <Badge tone="danger">Time conflict</Badge>}</> },
    { key: 'sessions', label: 'Weekly sessions', render: (slot) => <div className="offering-session-list">{slot.sessions.map((session, index) => <div key={index}>{session.day}, {formatTimeRange(session.startTime, session.endTime)}<div className="muted">Room {session.room}</div></div>)}</div> },
    { key: 'capacity', label: 'Capacity', render: (slot) => <dl className="offering-capacity"><div><dt>Maximum</dt><dd>{slot.maxCapacity}</dd></div><div><dt>Assigned</dt><dd>{slot.assignedCount ?? 'Not provided'}</dd></div><div><dt>Remaining</dt><dd>{slot.remainingCapacity ?? (typeof slot.assignedCount === 'number' ? slot.maxCapacity - slot.assignedCount : 'Not provided')}</dd></div></dl> },
    { key: 'actions', label: 'Actions', render: (slot) => <div className="offering-actions"><Link className="button button-secondary button-small" aria-label={`Edit ${slot.type} group ${slot.groupNumber}`} to={`/course-offerings/${encodeURIComponent(offeringId)}/groups/${encodeURIComponent(idOf(slot))}/edit?${new URLSearchParams({ returnTo: listPath })}`}><Pencil size={14} aria-hidden="true" />Edit</Link><button type="button" className="icon-button" disabled={busy} aria-label={`Delete ${slot.type} group ${slot.groupNumber}`} onClick={() => confirm('delete-group', slot)}><Trash2 size={16} aria-hidden="true" /></button></div> },
  ];
  const action = confirmation?.action;
  const isPublication = action === 'publish' || action === 'unpublish';
  const titles = { publish: 'Publish offering?', unpublish: 'Unpublish offering?', 'delete-offering': 'Delete offering?', 'delete-group': 'Delete teaching group?' };
  return (
    <section className="page-stack offering-workspace" aria-label="Course offering">
      <PageHeading eyebrow="Course offerings" title={course ? `${course.code || idOf(offering.courseId)} / ${course.name || 'Course'}` : 'Course offering'} description={offering ? formatTerm(term || offering.termId) : undefined} backTo={listPath} backLabel="Back to course offerings" />
      <ResourceState status={resource.status} error={resource.error} onRetry={resource.retry}>
        {offering && <>
          {notice && <p className="notice" role="status">{notice}</p>}
          <section className="panel offering-publication">
            <div className="offering-status-line"><Badge tone={offering.isPublished ? 'success' : 'neutral'}>{offering.isPublished ? 'Published' : 'Draft'}</Badge><span className="muted">{formatTerm(term || offering.termId)}</span></div>
            <PublicationReadiness offering={offering} course={course} />
            <div className="offering-actions">
              <button type="button" className={`button ${offering.isPublished ? 'button-secondary' : 'button-primary'}`} disabled={busy} onClick={() => confirm(offering.isPublished ? 'unpublish' : 'publish')}>{offering.isPublished ? 'Unpublish' : 'Publish'} offering</button>
              <button type="button" className="button button-danger" disabled={busy} onClick={() => confirm('delete-offering')}><Trash2 size={16} aria-hidden="true" />Delete offering</button>
            </div>
          </section>
          <nav className="offering-tabs" aria-label="Offering sections">
            {OFFERING_TABS.map((section) => <Link key={section} to={offeringDetailPath(offeringId, listPath, section)} aria-current={tab === section ? 'page' : undefined}>{section[0].toUpperCase() + section.slice(1)}{section === 'schedule' && <span className="offering-tab-count">{offering.slots.length}</span>}</Link>)}
          </nav>
          {tab === 'overview' ? <section className="panel" aria-labelledby="offering-details-heading">
            <div className="panel-header offering-panel-header"><h2 id="offering-details-heading">Offering overview</h2><Link className="button button-secondary button-small" to={`/course-offerings/${encodeURIComponent(offeringId)}/edit?${new URLSearchParams({ returnTo: listPath })}`}><Pencil size={15} aria-hidden="true" />Edit details</Link></div>
            <dl className="detail-grid offering-details"><div><dt className="detail-label">Instructors</dt><dd>{instructors}</dd></div><div><dt className="detail-label">Eligible groups</dt><dd>{formatGroups(offering.eligibleGroups)}</dd></div></dl>
            <ResourceState status={options.status} error={options.error} onRetry={options.retry}><CoursePreview course={course} /></ResourceState>
            <p className="muted">The course and term can't be changed. Add lecture, tutorial and lab groups on the Schedule tab. Editing keeps the offering published, and changes that would break students' schedules are refused.</p>
          </section> : <>
            <section className="panel offering-schedule" aria-labelledby="offering-schedule-heading">
              <div className="panel-header offering-panel-header"><div><h2 id="offering-schedule-heading">Weekly schedule</h2><p className="muted">Filter the timetable and the group list by teaching type or day. A tutorial or lab shows its paired lecture, for example (L1).</p></div></div>
              <FilterBar
                filters={[
                  { key: 'groupType', label: 'Teaching type', value: groupType, options: GROUP_TYPES },
                  { key: 'day', label: 'Session day', value: day, options: SESSION_DAYS },
                ]}
                onFilterChange={changeScheduleFilter}
                onClear={changeScheduleFilter}
              />
              {clashes.length > 0 && <div className="notice notice-warning" role="alert"><p><strong>{clashes.length === 1 ? 'One time conflict' : `${clashes.length} time conflicts`} in this offering.</strong> Students in these groups cannot attend both sessions.</p><ul className="offering-clash-list">{clashes.map((clash) => <li key={`${clash.slotId}-${clash.day}`}>{clash.message}</li>)}</ul></div>}
              {filtered && !groupRows.length ? <p className="muted" role="status">No sessions match these filters. Try a different type or day.</p> : (
                <WeeklyGrid boxes={offeringScheduleBoxes(calendarGroups, course.code || '', clashes)} caption={`Weekly schedule for ${course.code || idOf(offering.courseId)}`} />
              )}
            </section>
            <section className="panel offering-groups" aria-labelledby="offering-groups-heading">
              <div className="panel-header offering-panel-header"><div><h2 id="offering-groups-heading">Teaching groups</h2><p className="muted">Capacity is shown for each group, not summed across different teaching components.</p></div>
                <div className="offering-actions">{SLOT_TYPES.map((type) => <Link key={type} className="button button-secondary button-small" to={`/course-offerings/${encodeURIComponent(offeringId)}/groups/new?${new URLSearchParams({ type, returnTo: listPath })}`}><Plus size={15} aria-hidden="true" />Add {type.toLowerCase()} group</Link>)}</div>
              </div>
              <DataTable columns={columns} rows={groupRows} rowKey="_id" caption={`Teaching groups for ${course.code || idOf(offering.courseId)}`} emptyTitle={filtered ? 'No teaching groups match these filters' : 'No teaching groups yet'} emptyDescription={filtered ? 'Try a different teaching type or day, or clear the schedule filters.' : 'Add a lecture, tutorial or lab group and its weekly sessions. Course-specific required components appear under publication readiness.'} />
            </section>
          </>}
          <ConfirmationDialog open={Boolean(confirmation)} title={titles[action] || 'Confirm change'} confirmLabel={isPublication ? action === 'publish' ? 'Publish offering' : 'Unpublish offering' : action === 'delete-group' ? 'Delete group' : 'Delete offering'} onConfirm={performAction} onCancel={() => { if (!busy) { setConfirmation(null); setRequestError(null); } }} busy={busy} error={requestError ? <RequestError error={requestError} role={null} /> : null} tone={action === 'publish' ? 'neutral' : 'danger'}>
            <p>{course.code || idOf(offering.courseId)} / {course.name || 'Course'}, {formatTerm(term || offering.termId)}</p>
            {isPublication ? <><p>Only this offering will be {action === 'publish' ? 'published for students' : 'returned to draft'}. No other offering in the term changes.</p>{action === 'publish' ? <PublicationReadiness offering={offering} course={course} /> : <p>You can't unpublish while students, schedules or templates use these groups.</p>}</> : action === 'delete-group' ? <><p>Delete {confirmation.slot.type} group {confirmation.slot.groupNumber} and its {formatCount(confirmation.slot.sessions.length, 'weekly session')}?</p><p>Assigned students: {confirmation.slot.assignedCount}. Deletion is blocked if students, schedules, templates or dependent groups use it.</p></> : <><p>Delete this offering and its {formatCount(offering.slots.length, 'teaching group')}? This cannot be undone.</p><p>If any students, schedules or templates use this offering, nothing is deleted.</p></>}
          </ConfirmationDialog>
        </>}
      </ResourceState>
    </section>
  );
}
