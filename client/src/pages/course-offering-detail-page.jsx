import { useRef, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import { ConfirmationDialog } from '../components/confirmation-dialog.jsx';
import { CoursePreview, OFFERING_TABS, PublicationReadiness, RequestError, courseFor, formatGroups, formatTerm, idOf, offeringDetailPath, offeringListPath } from '../components/course-offering-forms.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { SLOT_TYPES, deleteCourseOffering, deleteSlot, getCourseOffering, getOfferingSetup, setPublication } from '../services/course-offering-service.js';
import '../styles/course-offerings.css';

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
  const [params] = useSearchParams();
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
  const tab = OFFERING_TABS.includes(params.get('tab')) ? params.get('tab') : 'overview';
  const type = SLOT_TYPES[OFFERING_TABS.indexOf(tab) - 1];
  const groupRows = (offering?.slots ?? []).filter((slot) => slot.type === type).sort((first, second) => first.groupNumber - second.groupNumber);
  const instructors = offering?.instructorIds?.map((instructor) => instructor.fullName || options.data?.instructors.find((record) => idOf(record) === idOf(instructor))?.fullName || idOf(instructor)).join(', ') || 'None selected';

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
    { key: 'group', label: 'Group', render: (slot) => <><strong>{slot.type} group {slot.groupNumber}</strong>{slot.type !== 'Lecture' && <div className="muted">{slot.lectureGroup != null ? `Parent: Lecture group ${slot.lectureGroup}` : 'No parent lecture group'}</div>}</> },
    { key: 'sessions', label: 'Weekly sessions', render: (slot) => <div className="offering-session-list">{slot.sessions.map((session, index) => <div key={index}>{session.day} {session.startTime} - {session.endTime}<div className="muted">Room {session.room}</div></div>)}</div> },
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
            {OFFERING_TABS.map((section, index) => <Link key={section} to={offeringDetailPath(offeringId, listPath, section)} aria-current={tab === section ? 'page' : undefined}>{section[0].toUpperCase() + section.slice(1)}{index > 0 && <span className="offering-tab-count">{offering.slots.filter((slot) => slot.type === SLOT_TYPES[index - 1]).length}</span>}</Link>)}
          </nav>
          {tab === 'overview' ? <section className="panel" aria-labelledby="offering-details-heading">
            <div className="panel-header offering-panel-header"><h2 id="offering-details-heading">Offering overview</h2><Link className="button button-secondary button-small" to={`/course-offerings/${encodeURIComponent(offeringId)}/edit?${new URLSearchParams({ returnTo: listPath })}`}><Pencil size={15} aria-hidden="true" />Edit metadata</Link></div>
            <dl className="detail-grid offering-details"><div><dt className="detail-label">Instructors</dt><dd>{instructors}</dd></div><div><dt className="detail-label">Eligible groups</dt><dd>{formatGroups(offering.eligibleGroups)}</dd></div></dl>
            <ResourceState status={options.status} error={options.error} onRetry={options.retry}><CoursePreview course={course} /></ResourceState>
            <p className="muted">Course and term are fixed. Add lecture, tutorial and lab groups in their sections. Editing does not automatically unpublish an offering; the server refuses changes that would break schedules.</p>
          </section> : <section className="panel offering-groups" aria-labelledby="offering-groups-heading">
            <div className="panel-header offering-panel-header"><div><h2 id="offering-groups-heading">{type} groups</h2><p className="muted">Capacity is shown for each group, not summed across different teaching components.</p></div><Link className="button button-primary button-small" to={`/course-offerings/${encodeURIComponent(offeringId)}/groups/new?${new URLSearchParams({ type, returnTo: listPath })}`}><Plus size={15} aria-hidden="true" />Add {type.toLowerCase()} group</Link></div>
            <DataTable columns={columns} rows={groupRows} rowKey="_id" caption={`${type} groups for ${course.code || idOf(offering.courseId)}`} emptyTitle={`No ${type.toLowerCase()} groups yet`} emptyDescription={`Add a ${type.toLowerCase()} group and its weekly sessions. Course-specific required components appear under publication readiness.`} />
          </section>}
          <ConfirmationDialog open={Boolean(confirmation)} title={titles[action] || 'Confirm change'} confirmLabel={isPublication ? action === 'publish' ? 'Confirm publication' : 'Confirm unpublish' : action === 'delete-group' ? 'Delete group' : 'Delete offering'} onConfirm={performAction} onCancel={() => { if (!busy) { setConfirmation(null); setRequestError(null); } }} busy={busy} error={requestError ? <RequestError error={requestError} role={null} /> : null} tone={action === 'publish' ? 'neutral' : 'danger'}>
            <p>{course.code || idOf(offering.courseId)} / {course.name || 'Course'}, {formatTerm(term || offering.termId)}</p>
            {isPublication ? <><p>Only this offering will be {action === 'publish' ? 'published for students' : 'returned to draft'}. No other offering in the term changes.</p>{action === 'publish' ? <PublicationReadiness offering={offering} course={course} /> : <p>The server refuses unpublishing when students, schedules or templates use these groups.</p>}</> : action === 'delete-group' ? <><p>Delete {confirmation.slot.type} group {confirmation.slot.groupNumber} and its {confirmation.slot.sessions.length} weekly session(s)?</p><p>Assigned students: {confirmation.slot.assignedCount}. Deletion is blocked if students, schedules, templates or dependent groups use it.</p></> : <><p>Delete this offering and its {offering.slots.length} teaching group(s)? This cannot be undone.</p><p>No assigned groups are removed. The server refuses the entire deletion if students, schedules or templates use the offering.</p></>}
          </ConfirmationDialog>
        </>}
      </ResourceState>
    </section>
  );
}
