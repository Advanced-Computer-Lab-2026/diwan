import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import {
  EligibleGroupsEditor, InstructorPicker, RequestError, SlotFields,
  emptySlot, formatGroups, formatTerm, toSlotBody, toSlotForm,
} from '../components/course-offering-forms.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import {
  addSlot, deleteCourseOffering, deleteSlot, getCourseOffering, getOfferingSetup,
  setPublication, updateCourseOffering, updateSlot,
} from '../services/course-offering-service.js';
import '../styles/course-offerings.css';

export default function CourseOfferingDetailPage() {
  const { offeringId } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { data, status, error, retry } = useResource(getCourseOffering, [offeringId]);
  const { data: setup } = useResource(getOfferingSetup);
  // Saves return the updated offering, so the page shows it without reloading.
  const [saved, setSaved] = useState(null);
  const [feedback, setFeedback] = useState(() => (location.state?.notice ? { type: 'success', message: location.state.notice, area: 'page' } : null));
  const [busy, setBusy] = useState(false);
  const [editingDetails, setEditingDetails] = useState(null);
  const [slotForm, setSlotForm] = useState(null);
  const [confirming, setConfirming] = useState(null);

  const offering = saved?._id === offeringId ? saved : data;
  const isCurrent = status === 'success' && offering?._id === offeringId;
  const listPath = offering ? `/course-offerings?term=${encodeURIComponent(offering.termId._id)}` : '/course-offerings';

  // Feedback shows next to the part of the page that caused it: the page heading, details or slots.
  async function run(request, successMessage, area = 'page') {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await request();
      if (successMessage) setFeedback({ type: 'success', message: successMessage, area });
      return result ?? true;
    } catch (requestError) {
      setFeedback({ type: 'error', error: requestError, area });
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function saveDetails(event) {
    event.preventDefault();
    const updated = await run(() => updateCourseOffering(user, offeringId, editingDetails), 'Instructors and eligible groups saved.', 'details');
    if (updated) {
      setSaved(updated);
      setEditingDetails(null);
    }
  }

  async function saveSlot(event) {
    event.preventDefault();
    const body = toSlotBody(slotForm.values);
    const updated = await run(
      () => (slotForm.slotId ? updateSlot(user, offeringId, slotForm.slotId, body) : addSlot(user, offeringId, body)),
      slotForm.slotId ? `${body.type} group ${body.groupNumber} updated.` : `${body.type} group ${body.groupNumber} added.`,
      'slots',
    );
    if (updated) {
      setSaved(updated);
      setSlotForm(null);
    }
  }

  async function removeSlot(slot) {
    const done = await run(() => deleteSlot(user, offeringId, slot._id), `${slot.type} group ${slot.groupNumber} deleted.`, 'slots');
    setConfirming(null);
    if (done) setSaved({ ...offering, slots: offering.slots.filter((record) => record._id !== slot._id) });
  }

  async function togglePublication() {
    const publish = !offering.isPublished;
    const done = await run(
      () => setPublication(user, { termId: offering.termId._id, publish, offeringIds: [offering._id] }),
      publish ? `${offering.courseId.code} is now published for ${formatTerm(offering.termId)}.` : `${offering.courseId.code} is back to draft.`,
    );
    if (done) setSaved({ ...offering, isPublished: publish });
  }

  async function removeOffering() {
    const done = await run(() => deleteCourseOffering(user, offeringId));
    setConfirming(null);
    if (done) navigate(listPath, { replace: true });
  }

  const slotColumns = [
    {
      key: 'type', label: 'Slot',
      render: (slot) => (
        <div>
          <span className="course-name">{slot.type}</span>
          <div className="muted">Group {slot.groupNumber}{slot.lectureGroup ? ` · Lecture group ${slot.lectureGroup}` : ''}</div>
        </div>
      ),
    },
    {
      key: 'sessions', label: 'Meets',
      render: (slot) => (
        <div className="offering-session-list">
          {slot.sessions.map((session, index) => (
            <div key={index} className="offering-nowrap">
              {session.day} {session.startTime} - {session.endTime} <span className="muted">· {session.room}</span>
            </div>
          ))}
        </div>
      ),
    },
    {
      key: 'capacity', label: 'Assigned / capacity',
      render: (slot) => (
        <div>
          {slot.assignedCount} / {slot.maxCapacity}
          <div className="muted">{slot.remainingCapacity === 0 ? 'Full' : `${slot.remainingCapacity} seats left`}</div>
        </div>
      ),
    },
    {
      key: 'actions', label: 'Actions',
      render: (slot) => (confirming === slot._id ? (
        <div className="offering-actions">
          <button type="button" className="button button-danger-solid button-small" disabled={busy} onClick={() => removeSlot(slot)}>Delete</button>
          <button type="button" className="button button-secondary button-small" disabled={busy} onClick={() => setConfirming(null)}>Keep</button>
        </div>
      ) : (
        <div className="offering-actions">
          <button
            type="button"
            className="icon-button"
            aria-label={`Edit ${slot.type} group ${slot.groupNumber}`}
            title="Edit slot"
            disabled={busy}
            onClick={() => {
              setFeedback(null);
              setSlotForm({ slotId: slot._id, values: toSlotForm(slot) });
            }}
          >
            <Pencil size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={`Delete ${slot.type} group ${slot.groupNumber}`}
            title="Delete slot"
            disabled={busy}
            onClick={() => setConfirming(slot._id)}
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      )),
    },
  ];

  return (
    <section className="page-stack" aria-label="Course offering">
      <PageHeading
        eyebrow="Course offerings"
        title={isCurrent ? `${offering.courseId.code} / ${offering.courseId.name}` : 'Course offering'}
        description={isCurrent ? `${formatTerm(offering.termId)} term / ${offering.courseId.creditHours} credit hours` : undefined}
        backTo={listPath}
        backLabel="Back to course offerings"
        actions={isCurrent && (
          <>
            <button type="button" className="button button-danger" disabled={busy} onClick={() => setConfirming('offering')}>
              <Trash2 size={16} aria-hidden="true" />Delete offering
            </button>
            <button type="button" className={`button ${offering.isPublished ? 'button-secondary' : 'button-primary'}`} disabled={busy} onClick={togglePublication}>
              {offering.isPublished ? 'Unpublish' : 'Publish'}
            </button>
          </>
        )}
      />
      <Feedback feedback={feedback} area="page" />
      <ResourceState status={status} error={error} onRetry={retry}>
        {isCurrent && (
          <>
            {confirming === 'offering' && (
              <div className="notice notice-warning offering-confirm" role="alert">
                <p>Delete the {offering.courseId.code} offering for {formatTerm(offering.termId)}? Its {offering.slots.length} slot(s) are deleted too.</p>
                <div className="offering-actions">
                  <button type="button" className="button button-secondary button-small" disabled={busy} onClick={() => setConfirming(null)}>Keep offering</button>
                  <button type="button" className="button button-danger-solid button-small" disabled={busy} onClick={removeOffering}>Yes, delete it</button>
                </div>
              </div>
            )}
            <section className="panel" aria-labelledby="offering-details-heading">
              <div className="panel-header offering-panel-header">
                <h2 id="offering-details-heading">Offering details</h2>
                {!editingDetails && (
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    disabled={busy || !setup}
                    onClick={() => {
                      setFeedback(null);
                      setEditingDetails({
                        instructorIds: offering.instructorIds.map((instructor) => instructor._id),
                        eligibleGroups: offering.eligibleGroups.map(({ major, semester }) => ({ major, semester })),
                      });
                    }}
                  >
                    <Pencil size={15} aria-hidden="true" />Edit
                  </button>
                )}
              </div>
              <Feedback feedback={feedback} area="details" />
              <dl className="detail-grid offering-details">
                <div className="detail-item"><dt className="detail-label">Status</dt><dd className="detail-value"><Badge tone={offering.isPublished ? 'success' : 'neutral'}>{offering.isPublished ? 'Published' : 'Draft'}</Badge></dd></div>
                <div className="detail-item"><dt className="detail-label">Instructors</dt><dd className="detail-value">{offering.instructorIds.map((instructor) => instructor.fullName).join(', ')}</dd></div>
                <div className="detail-item"><dt className="detail-label">Eligible groups</dt><dd className="detail-value">{formatGroups(offering.eligibleGroups)}</dd></div>
              </dl>
              {editingDetails && (
                <form className="offering-form offering-edit" onSubmit={saveDetails}>
                  <InstructorPicker
                    instructors={setup.instructors}
                    value={editingDetails.instructorIds}
                    disabled={busy}
                    onChange={(value) => setEditingDetails((current) => ({ ...current, instructorIds: value }))}
                  />
                  <EligibleGroupsEditor
                    value={editingDetails.eligibleGroups}
                    disabled={busy}
                    onChange={(value) => setEditingDetails((current) => ({ ...current, eligibleGroups: value }))}
                  />
                  <div className="offering-actions offering-actions-end">
                    <button type="button" className="button button-secondary" disabled={busy} onClick={() => setEditingDetails(null)}>Cancel</button>
                    <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Saving...' : 'Save changes'}</button>
                  </div>
                </form>
              )}
              {!editingDetails && <p className="muted">The course and term of an offering cannot change. Delete it and create a new one instead.</p>}
            </section>
            <section className="panel" aria-labelledby="offering-slots-heading">
              <div className="panel-header offering-panel-header">
                <div>
                  <h2 id="offering-slots-heading">Lecture, tutorial and lab slots</h2>
                  <p className="muted">Two slots cannot use the same room at overlapping times in this term.</p>
                </div>
                {!slotForm && (
                  <button type="button" className="button button-primary button-small" disabled={busy} onClick={() => { setFeedback(null); setSlotForm({ slotId: null, values: emptySlot() }); }}>
                    <Plus size={15} aria-hidden="true" />Add slot
                  </button>
                )}
              </div>
              <Feedback feedback={feedback} area="slots" />
              <DataTable
                columns={slotColumns}
                rows={offering.slots}
                rowKey="_id"
                caption={`Slots for ${offering.courseId.code}`}
                emptyTitle="No slots yet"
                emptyDescription="Add at least one lecture, tutorial or lab before publishing this offering."
              />
              {slotForm && (
                <form className="offering-slot-editor" onSubmit={saveSlot}>
                  <h3>{slotForm.slotId ? 'Edit slot' : 'New slot'}</h3>
                  <SlotFields
                    label={slotForm.slotId ? 'Edit slot' : 'New slot'}
                    value={slotForm.values}
                    disabled={busy}
                    onChange={(values) => setSlotForm((current) => ({ ...current, values }))}
                  />
                  <div className="offering-actions offering-actions-end">
                    <button type="button" className="button button-secondary" disabled={busy} onClick={() => setSlotForm(null)}>Cancel</button>
                    <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Saving...' : slotForm.slotId ? 'Save slot' : 'Add slot'}</button>
                  </div>
                </form>
              )}
            </section>
          </>
        )}
      </ResourceState>
    </section>
  );
}

function Feedback({ feedback, area }) {
  if (feedback?.area !== area) return null;
  return feedback.type === 'success'
    ? <p className="notice offering-feedback" role="status">{feedback.message}</p>
    : <div className="offering-feedback"><RequestError error={feedback.error} /></div>;
}
