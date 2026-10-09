import { useId, useState } from 'react';
import { Plus } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import {
  EligibleGroupsEditor, InstructorPicker, RequestError, SlotFields,
  emptyGroup, emptySlot, formatGroups, formatTerm, toSlotBody,
} from '../components/course-offering-forms.jsx';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import {
  MAJORS, SLOT_TYPES, createCourseOffering, getCourseOfferings, getOfferingSetup, setPublication,
} from '../services/course-offering-service.js';
import '../styles/course-offerings.css';

export default function CourseOfferingsPage() {
  const { data: setup, status, error, retry } = useResource(getOfferingSetup);
  const [searchParams, setSearchParams] = useSearchParams();
  const termSelectId = useId();
  const terms = setup?.terms ?? [];
  const requestedTerm = searchParams.get('term');
  const term = terms.find((record) => record._id === requestedTerm) ?? terms[0];

  return (
    <section className="page-stack" aria-label="Course offerings">
      <PageHeading
        eyebrow="Administration"
        title="Course offerings"
        description="Choose which courses run each term, who teaches them, which groups can take them, and their lecture, tutorial and lab slots."
        backTo="/"
        backLabel="Back to overview"
      />
      <ResourceState
        status={status}
        error={error}
        onRetry={retry}
        empty={status === 'success' && terms.length === 0}
        emptyTitle="No academic terms yet"
        emptyDescription="Course offerings belong to a term. Add an academic term first."
      >
        {term && (
          <>
            <div className="panel year-picker">
              <label className="detail-label" htmlFor={termSelectId}>Academic term</label>
              <select
                id={termSelectId}
                value={term._id}
                onChange={(event) => setSearchParams({ term: event.target.value })}
              >
                {terms.map((record) => <option key={record._id} value={record._id}>{formatTerm(record)}</option>)}
              </select>
              <p className="muted">Students only see offerings after they are published for the term.</p>
            </div>
            <TermOfferings key={term._id} term={term} setup={setup} />
          </>
        )}
      </ResourceState>
    </section>
  );
}

function TermOfferings({ term, setup }) {
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(getCourseOfferings, [term._id]);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ status: '', major: '' });
  const [selected, setSelected] = useState([]);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const headingId = useId();
  const offerings = data ?? [];
  const query = search.trim().toLowerCase();
  const hasFilters = Boolean(search || filters.status || filters.major);

  const visibleOfferings = offerings.filter((offering) => (
    (!query || [offering.courseId.code, offering.courseId.name, ...offering.instructorIds.map((instructor) => instructor.fullName)]
      .some((value) => value.toLowerCase().includes(query)))
    && (!filters.status || (filters.status === 'published') === offering.isPublished)
    && (!filters.major || offering.eligibleGroups.some((group) => group.major === filters.major))
  ));
  const visibleIds = visibleOfferings.map((offering) => offering._id);
  const selectedIds = selected.filter((id) => visibleIds.includes(id));
  const allSelected = visibleIds.length > 0 && selectedIds.length === visibleIds.length;

  const filterOptions = [
    {
      key: 'status', label: 'Status', value: filters.status,
      options: [{ value: '', label: 'All statuses' }, { value: 'published', label: 'Published' }, { value: 'draft', label: 'Draft' }],
    },
    {
      key: 'major', label: 'Eligible major', value: filters.major,
      options: [{ value: '', label: 'All majors' }, ...MAJORS.map((major) => ({ value: major, label: major }))],
    },
  ];

  const toggle = (id) => setSelected((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));

  const columns = [
    {
      key: 'select',
      label: (
        <span className="offering-select">
          <input
            type="checkbox"
            aria-label="Select all shown offerings"
            checked={allSelected}
            disabled={visibleIds.length === 0}
            onChange={() => setSelected(allSelected ? [] : visibleIds)}
          />
        </span>
      ),
      render: (offering) => (
        <span className="offering-select">
          <input
            type="checkbox"
            aria-label={`Select ${offering.courseId.code}`}
            checked={selectedIds.includes(offering._id)}
            onChange={() => toggle(offering._id)}
          />
        </span>
      ),
    },
    {
      key: 'course', label: 'Course',
      render: (offering) => (
        <div>
          <Link className="inline-link course-code" to={`/course-offerings/${encodeURIComponent(offering._id)}`}>{offering.courseId.code}</Link>
          <div className="muted">{offering.courseId.name}</div>
        </div>
      ),
    },
    {
      key: 'instructors', label: 'Instructors',
      render: (offering) => (
        <div className="offering-cell-list">{offering.instructorIds.map((instructor) => <span key={instructor._id}>{instructor.fullName}</span>)}</div>
      ),
    },
    { key: 'groups', label: 'Eligible groups', render: (offering) => formatGroups(offering.eligibleGroups) },
    { key: 'slots', label: 'Slots', render: (offering) => summarizeSlots(offering.slots) },
    {
      key: 'seats', label: 'Seats assigned',
      render: (offering) => {
        const capacity = offering.slots.reduce((total, slot) => total + slot.maxCapacity, 0);
        const assigned = offering.slots.reduce((total, slot) => total + slot.assignedCount, 0);
        return capacity ? `${assigned} / ${capacity}` : 'None';
      },
    },
    {
      key: 'status', label: 'Status',
      render: (offering) => <Badge tone={offering.isPublished ? 'success' : 'neutral'}>{offering.isPublished ? 'Published' : 'Draft'}</Badge>,
    },
  ];

  async function changePublication(publish) {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await setPublication(user, {
        termId: term._id,
        publish,
        offeringIds: selectedIds.length > 0 ? selectedIds : undefined,
      });
      const unchanged = result.alreadyInState > 0 ? ` ${result.alreadyInState} already ${publish ? 'published' : 'unpublished'}.` : '';
      setFeedback({ type: 'success', message: `${result.message}.${unchanged}` });
      setSelected([]);
      retry();
    } catch (requestError) {
      setFeedback({ type: 'error', error: requestError });
    } finally {
      setBusy(false);
    }
  }

  function clearFilters() {
    setSearch('');
    setFilters({ status: '', major: '' });
  }

  const published = offerings.filter((offering) => offering.isPublished).length;
  const scope = selectedIds.length > 0 ? `selected (${selectedIds.length})` : 'all in term';

  return (
    <>
      {creating ? (
        <CreateOfferingPanel
          term={term}
          setup={setup}
          offeredCourseIds={offerings.map((offering) => offering.courseId._id)}
          onCancel={() => setCreating(false)}
        />
      ) : null}
      <ResourceState status={status} error={error} onRetry={retry}>
        <section className="panel" aria-labelledby={`${headingId}-heading`}>
          <div className="panel-header offering-panel-header">
            <div>
              <h2 id={`${headingId}-heading`}>{formatTerm(term)} offerings</h2>
              <p className="muted">Open an offering to edit its instructors, groups and slots.</p>
            </div>
            {!creating && (
              <button type="button" className="button button-primary" onClick={() => { setCreating(true); setFeedback(null); }}>
                <Plus size={16} aria-hidden="true" />New offering
              </button>
            )}
          </div>
          <dl className="metric-grid offering-metrics">
            <div className="metric"><dt className="detail-label">Offerings</dt><dd>{offerings.length}</dd></div>
            <div className="metric"><dt className="detail-label">Published</dt><dd>{published}</dd></div>
            <div className="metric"><dt className="detail-label">Drafts</dt><dd>{offerings.length - published}</dd></div>
            <div className="metric"><dt className="detail-label">Slots</dt><dd>{offerings.reduce((total, offering) => total + offering.slots.length, 0)}</dd></div>
          </dl>
          <FilterBar
            search={search}
            onSearch={setSearch}
            searchLabel="Search offerings"
            placeholder="Course code, name or instructor"
            filters={filterOptions}
            onFilterChange={(key, value) => setFilters((current) => ({ ...current, [key]: value }))}
            onClear={hasFilters ? clearFilters : undefined}
          />
          {feedback?.type === 'success' && <p className="notice offering-feedback" role="status">{feedback.message}</p>}
          {feedback?.type === 'error' && <div className="offering-feedback"><RequestError error={feedback.error} /></div>}
          <div className="offering-toolbar">
            <p className="muted" role="status">
              Showing {visibleOfferings.length} of {offerings.length} offerings{selectedIds.length > 0 ? `, ${selectedIds.length} selected` : ''}
            </p>
            <div className="offering-actions">
              <button type="button" className="button button-secondary button-small" disabled={busy || offerings.length === 0} onClick={() => changePublication(false)}>
                Unpublish {scope}
              </button>
              <button type="button" className="button button-primary button-small" disabled={busy || offerings.length === 0} onClick={() => changePublication(true)}>
                Publish {scope}
              </button>
            </div>
          </div>
          <DataTable
            columns={columns}
            rows={visibleOfferings}
            rowKey="_id"
            caption={`Course offerings for ${formatTerm(term)}`}
            emptyTitle={offerings.length === 0 ? 'No offerings in this term yet' : 'No matching offerings'}
            emptyDescription={offerings.length === 0 ? 'Use New offering to add the first course for this term.' : 'Try a different search, or clear the filters.'}
          />
        </section>
      </ResourceState>
    </>
  );
}

function summarizeSlots(slots) {
  if (slots.length === 0) return <span className="muted">No slots yet</span>;
  const counts = SLOT_TYPES.map((type) => [type, slots.filter((slot) => slot.type === type).length]).filter(([, count]) => count > 0);
  return (
    <div className="offering-cell-list">
      {counts.map(([type, count]) => <span key={type}>{count} {type.toLowerCase()}{count > 1 ? 's' : ''}</span>)}
    </div>
  );
}

function CreateOfferingPanel({ term, setup, offeredCourseIds, onCancel }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const courseSelectId = useId();
  const availableCourses = setup.courses
    .filter((course) => !offeredCourseIds.includes(course._id))
    .sort((first, second) => first.code.localeCompare(second.code));
  const [form, setForm] = useState(() => ({
    courseId: availableCourses[0]?._id ?? '',
    instructorIds: [],
    eligibleGroups: [emptyGroup()],
    slots: [],
  }));
  const [busy, setBusy] = useState(false);
  const [requestError, setRequestError] = useState(null);
  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setRequestError(null);
    try {
      const offering = await createCourseOffering(user, { ...form, termId: term._id, slots: form.slots.map(toSlotBody) });
      navigate(`/course-offerings/${encodeURIComponent(offering._id)}`, {
        state: { notice: `${offering.courseId.code} was added to ${formatTerm(term)} as a draft. Publish it when its slots are ready.` },
      });
    } catch (error) {
      setRequestError(error);
      setBusy(false);
    }
  }

  return (
    <section className="panel" aria-labelledby={`${courseSelectId}-heading`}>
      <div className="panel-header">
        <div>
          <h2 id={`${courseSelectId}-heading`}>New offering for {formatTerm(term)}</h2>
          <p className="muted">New offerings start as drafts. You can add slots now or later.</p>
        </div>
      </div>
      {availableCourses.length === 0 ? (
        <div className="offering-confirm">
          <p className="muted">Every course in the catalogue already has an offering in this term.</p>
          <button type="button" className="button button-secondary" onClick={onCancel}>Close</button>
        </div>
      ) : (
        <form className="offering-form" onSubmit={handleSubmit}>
          <div className="offering-form-grid">
            <div>
              <label htmlFor={courseSelectId}>Course</label>
              <select id={courseSelectId} value={form.courseId} disabled={busy} onChange={(event) => update('courseId', event.target.value)}>
                {availableCourses.map((course) => <option key={course._id} value={course._id}>{course.code} / {course.name}</option>)}
              </select>
            </div>
          </div>
          <InstructorPicker instructors={setup.instructors} value={form.instructorIds} disabled={busy} onChange={(value) => update('instructorIds', value)} />
          <EligibleGroupsEditor value={form.eligibleGroups} disabled={busy} onChange={(value) => update('eligibleGroups', value)} />
          <fieldset className="offering-fieldset" disabled={busy}>
            <legend>Slots</legend>
            {form.slots.length === 0 && <p className="muted">No slots added yet. An offering needs at least one slot before it can be published.</p>}
            <div className="offering-rows">
              {form.slots.map((slot, index) => (
                <SlotFields
                  key={index}
                  label={`Slot ${index + 1}`}
                  value={slot}
                  onChange={(value) => update('slots', form.slots.map((current, position) => (position === index ? value : current)))}
                  onRemove={() => update('slots', form.slots.filter((_, position) => position !== index))}
                />
              ))}
            </div>
            <button type="button" className="button button-quiet offering-add" onClick={() => update('slots', [...form.slots, emptySlot()])}>
              <Plus size={15} aria-hidden="true" />Add slot
            </button>
          </fieldset>
          <RequestError error={requestError} />
          <div className="offering-actions offering-actions-end">
            <button type="button" className="button button-secondary" disabled={busy} onClick={onCancel}>Cancel</button>
            <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Creating offering...' : 'Create offering'}</button>
          </div>
        </form>
      )}
    </section>
  );
}
