import { useEffect, useId, useRef, useState } from 'react';
import { Copy, Plus } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import { ConfirmationDialog } from '../components/confirmation-dialog.jsx';
import { RequestError, formatGroups, formatTerm, idOf, courseFor, offeringDetailPath, publicationReadiness } from '../components/course-offering-forms.jsx';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { MAJORS, SLOT_TYPES, duplicateCourseOfferings, getCourseOfferings, getOfferingSetup, setPublication } from '../services/course-offering-service.js';
import { formatCount } from '../utils/format.js';
import '../styles/course-offerings.css';

export default function CourseOfferingsPage() {
  const { user } = useAuth();
  return user?.role === 'administrator' ? <OfferingsWorkspace /> : <ResourceState status="error" error={{ status: 403, message: 'Only administrators can manage course offerings.' }} />;
}

function OfferingsWorkspace() {
  const { data: setup, status, error, retry } = useResource(getOfferingSetup);
  const [params, setParams] = useSearchParams();
  const termSelectId = useId();
  const terms = setup?.terms ?? [];
  const term = terms.find((record) => idOf(record) === params.get('term')) ?? terms[0];
  function changeTerm(termId) {
    const next = new URLSearchParams(params);
    next.set('term', termId);
    setParams(next);
  }
  return (
    <section className="page-stack offering-workspace" aria-label="Course offerings">
      <PageHeading eyebrow="Administration" title="Course offerings" description="Build a term's teaching groups, then publish the exact offerings students should see." backTo="/" backLabel="Back to overview" />
      <ResourceState status={status} error={error} onRetry={retry} empty={status === 'success' && !terms.length} emptyTitle="No academic terms yet" emptyDescription="Add an academic term before creating course offerings.">
        {term && <>
          <div className="panel year-picker">
            <label className="detail-label" htmlFor={termSelectId}>Academic term</label>
            <select id={termSelectId} value={idOf(term)} onChange={(event) => changeTerm(event.target.value)}>{terms.map((record) => <option key={idOf(record)} value={idOf(record)}>{formatTerm(record)}</option>)}</select>
            <p className="muted">Drafts are private until published. Changing the term clears row selection.</p>
          </div>
          <TermOfferings key={idOf(term)} term={term} setup={setup} />
        </>}
      </ResourceState>
    </section>
  );
}

function TermOfferings({ term, setup }) {
  const { data, status, error, retry } = useResource(getCourseOfferings, [idOf(term)]);
  const [notice, setNotice] = useState('');
  const [report, setReport] = useState(null);
  return (
    <ResourceState status={status} error={error} onRetry={retry}>
      {data && <OfferingTable offerings={data} term={term} setup={setup} notice={notice} report={report} onSaved={(message, result = null) => { setNotice(message); setReport(result); retry(); }} />}
    </ResourceState>
  );
}

// Req 24: copy a previous term's offerings into this term as drafts
function DuplicateOfferings({ term, setup, onSaved }) {
  const { user } = useAuth();
  const sourceSelectId = useId();
  const sources = (setup.terms ?? []).filter((record) => new Date(record.termStart) < new Date(term.termStart));
  const [open, setOpen] = useState(false);
  const [sourceId, setSourceId] = useState('');
  const [busy, setBusy] = useState(false);
  const [requestError, setRequestError] = useState(null);
  const source = sources.find((record) => idOf(record) === sourceId) ?? sources[0];

  async function duplicate() {
    if (!source || busy) return;
    setBusy(true);
    setRequestError(null);
    try {
      const result = await duplicateCourseOfferings(user, { sourceAcademicYear: source.academicYear, sourceSeason: source.season, termId: idOf(term) });
      setOpen(false);
      onSaved(`${result.message}. Review the drafts below, then publish them when they are ready.`, result);
    } catch (error) { setRequestError(error); }
    finally { setBusy(false); }
  }

  return <>
    <button type="button" className="button button-secondary" disabled={!sources.length} title={sources.length ? undefined : 'There is no earlier term to copy from'} onClick={() => { setRequestError(null); setOpen(true); }}><Copy size={16} aria-hidden="true" />Duplicate offerings</button>
    <ConfirmationDialog open={open} title={`Copy offerings into ${formatTerm(term)}?`} confirmLabel="Copy offerings" tone="primary" busy={busy} onConfirm={duplicate} onCancel={() => { if (!busy) setOpen(false); }} error={requestError ? <RequestError error={requestError} role={null} /> : null}>
      <label className="detail-label" htmlFor={sourceSelectId}>Copy from</label>
      <select id={sourceSelectId} value={idOf(source)} disabled={busy} onChange={(event) => setSourceId(event.target.value)}>{sources.map((record) => <option key={idOf(record)} value={idOf(record)}>{formatTerm(record)}</option>)}</select>
      <p>Courses, instructors, eligible groups and lecture, tutorial and lab groups are copied as unpublished drafts with full capacity.</p>
      <p>Students, schedules and requests are never copied. Courses already in {formatTerm(term)} or not offered in {term.season} are skipped.</p>
    </ConfirmationDialog>
  </>;
}

function DuplicateReport({ report }) {
  if (!report.skipped?.length && !report.conflicts?.length) return null;
  return <div className="offering-duplicate-report">
    {report.conflicts?.length > 0 && <div className="offering-readiness offering-readiness-blocked">
      <h3>Conflicts to fix before publishing</h3>
      <ul>{report.conflicts.map((conflict, index) => <li key={index}><span className="course-code">{conflict.code}</span> {conflict.type}: {conflict.message}</li>)}</ul>
    </div>}
    {report.skipped?.length > 0 && <div className="offering-readiness">
      <h3>Skipped offerings</h3>
      <ul>{report.skipped.map((entry, index) => <li key={index}><span className="course-code">{entry.code}</span> {entry.reason}</li>)}</ul>
    </div>}
  </div>;
}

function OfferingTable({ offerings, term, setup, notice, report, onSaved }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const context = params.toString();
  const [selection, setSelection] = useState({ context, ids: [] });
  const selected = selection.context === context ? selection.ids : [];
  const setSelected = (update) => setSelection((current) => ({ context, ids: typeof update === 'function' ? update(current.context === context ? current.ids : []) : update }));
  const [confirmation, setConfirmation] = useState(null);
  const [busy, setBusy] = useState(false);
  const [requestError, setRequestError] = useState(null);
  const submitting = useRef(false);
  useEffect(() => {
    setSelection((current) => current.context === context ? current : { context, ids: [] });
    setConfirmation(null);
    setRequestError(null);
  }, [context]);
  const search = params.get('search') ?? '';
  const status = ['draft', 'published'].includes(params.get('status')) ? params.get('status') : '';
  const major = MAJORS.includes(params.get('major')) ? params.get('major') : '';
  const listParams = new URLSearchParams(params);
  listParams.set('term', idOf(term));
  const listPath = `/course-offerings?${listParams}`;
  const query = search.trim().toLowerCase();
  const visible = offerings.filter((offering) => {
    const course = courseFor(offering, setup);
    const instructors = (offering.instructorIds ?? []).map((instructor) => typeof instructor === 'object' ? instructor.fullName : setup.instructors.find((record) => idOf(record) === instructor)?.fullName ?? instructor);
    return (!query || [course.code, course.name, ...instructors].some((value) => value?.toLowerCase().includes(query)))
      && (!status || (status === 'published') === offering.isPublished)
      && (!major || offering.eligibleGroups?.some((group) => group.major === major));
  });
  const visibleIds = visible.map(idOf);
  const selectedOfferings = visible.filter((offering) => selected.includes(idOf(offering)));
  const allSelected = visible.length > 0 && selectedOfferings.length === visible.length;
  const selectedBlockers = selectedOfferings.filter((offering) => !offering.isPublished).flatMap((offering) => publicationReadiness(offering, courseFor(offering, setup)).blockers.map((reason) => `${courseFor(offering, setup).code || idOf(offering.courseId)}: ${reason}`));

  function filter(key, value) {
    const next = new URLSearchParams(params);
    next.set('term', idOf(term));
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: key === 'search' });
  }
  function confirm(publish, targets) {
    if (!targets.length) return;
    setRequestError(null);
    setConfirmation({ publish, targets });
  }
  async function changePublication() {
    if (!confirmation || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setRequestError(null);
    try {
      const result = await setPublication(user, { termId: idOf(term), publish: confirmation.publish, offeringIds: confirmation.targets.map(idOf) });
      setConfirmation(null);
      onSaved(result.message);
    } catch (error) { setRequestError(error); }
    finally { submitting.current = false; setBusy(false); }
  }
  const columns = [
    { key: 'select', label: <input className="offering-checkbox" type="checkbox" aria-label="Select all shown offerings" checked={allSelected} disabled={!visible.length} onChange={() => setSelected(allSelected ? [] : visibleIds)} />,
      render: (offering) => <input className="offering-checkbox" type="checkbox" aria-label={`Select ${courseFor(offering, setup).code || idOf(offering.courseId)}`} checked={selected.includes(idOf(offering))} onChange={() => setSelected((current) => current.includes(idOf(offering)) ? current.filter((id) => id !== idOf(offering)) : [...current, idOf(offering)])} /> },
    { key: 'course', label: 'Course', render: (offering) => {
      const course = courseFor(offering, setup);
      return <Link className="inline-link offering-course-link" aria-label={`${course.code || idOf(offering.courseId)} ${course.name || 'Course details unavailable'}`} to={offeringDetailPath(idOf(offering), listPath)}><span className="course-code">{course.code || idOf(offering.courseId)}</span><span>{course.name || 'Course details unavailable'}</span></Link>;
    } },
    { key: 'eligibility', label: 'Eligibility', render: (offering) => formatGroups(offering.eligibleGroups) },
    { key: 'instructors', label: 'Instructors', render: (offering) => <div className="offering-cell-list">{(offering.instructorIds ?? []).map((instructor) => <span key={idOf(instructor)}>{instructor.fullName || setup.instructors.find((record) => idOf(record) === idOf(instructor))?.fullName || idOf(instructor)}</span>)}</div> },
    { key: 'groups', label: 'Teaching groups', render: (offering) => <div className="offering-cell-list">{SLOT_TYPES.map((type) => <span key={type}>{formatCount((offering.slots ?? []).filter((slot) => slot.type === type).length, `${type.toLowerCase()} group`)}</span>)}</div> },
    { key: 'status', label: 'Status', render: (offering) => <><Badge tone={offering.isPublished ? 'success' : 'neutral'}>{offering.isPublished ? 'Published' : 'Draft'}</Badge>{!offering.isPublished && <span className="offering-readiness-label">{offering.publicationReadiness?.ready === true ? 'Ready' : offering.publicationReadiness?.ready === false ? 'Blocked' : 'Not checked'}</span>}</> },
    { key: 'actions', label: 'Actions', render: (offering) => {
      const blockers = publicationReadiness(offering, courseFor(offering, setup)).blockers;
      return <div className="offering-row-actions">{!offering.isPublished && blockers.length > 0 && <ul className="offering-row-blockers">{blockers.map((reason) => <li key={reason}>{reason}</li>)}</ul>}<button type="button" className="button button-secondary button-small" disabled={busy} onClick={() => confirm(!offering.isPublished, [offering])}>{offering.isPublished ? 'Unpublish' : 'Publish'} {courseFor(offering, setup).code || idOf(offering.courseId)}</button></div>;
    } },
  ];
  const published = offerings.filter((offering) => offering.isPublished).length;
  return (
    <section className="panel offering-list" aria-labelledby="term-offerings-heading">
      <div className="panel-header offering-panel-header">
        <div><h2 id="term-offerings-heading">{formatTerm(term)}</h2><p className="muted">{formatCount(offerings.length, 'offering')} / {published} published / {formatCount(offerings.length - published, 'draft')}</p></div>
        <div className="offering-actions">
          <DuplicateOfferings term={term} setup={setup} onSaved={onSaved} />
          <Link className="button button-primary" to={`/course-offerings/new?${new URLSearchParams({ term: idOf(term), returnTo: listPath })}`}><Plus size={16} aria-hidden="true" />New offering</Link>
        </div>
      </div>
      <FilterBar search={search} onSearch={(value) => filter('search', value)} searchLabel="Search offerings" placeholder="Course code, name or instructor" filters={[
        { key: 'status', label: 'Publication status', value: status, options: [{ value: '', label: 'All statuses' }, { value: 'published', label: 'Published' }, { value: 'draft', label: 'Draft' }] },
        { key: 'major', label: 'Eligible major', value: major, options: [{ value: '', label: 'All majors' }, ...MAJORS.map((value) => ({ value, label: value }))] },
      ]} onFilterChange={filter} onClear={search || status || major ? () => setParams({ term: idOf(term) }) : undefined} />
      {notice && <p className="notice offering-feedback" role="status">{notice}</p>}
      {report && <DuplicateReport report={report} />}
      <p className="muted offering-selection-note">Selection is cleared whenever the term, search or filters change. Publication never applies to unselected rows.</p>
      {selectedBlockers.length > 0 && <div className="offering-readiness offering-readiness-blocked"><h3>Selected draft blockers</h3><ul>{selectedBlockers.map((reason, index) => <li key={index}>{reason}</li>)}</ul></div>}
      <div className="offering-toolbar">
        <p className="muted" role="status">Showing {visible.length} of {formatCount(offerings.length, 'offering')}, {selectedOfferings.length} selected</p>
        <div className="offering-actions">
          <button type="button" className="button button-secondary button-small" disabled={busy || !selectedOfferings.length} onClick={() => confirm(false, selectedOfferings)}>Unpublish selected ({selectedOfferings.length})</button>
          <button type="button" className="button button-primary button-small" disabled={busy || !selectedOfferings.length} onClick={() => confirm(true, selectedOfferings)}>Publish selected ({selectedOfferings.length})</button>
        </div>
      </div>
      <DataTable columns={columns} rows={visible} rowKey="_id" rowTo={(offering) => offeringDetailPath(idOf(offering), listPath)} caption={`Course offerings for ${formatTerm(term)}`} emptyTitle={!offerings.length ? 'No offerings in this term yet' : 'No offerings match these filters'} emptyDescription={!offerings.length ? 'Create a draft offering, then add teaching groups from its detail page.' : 'Try a different search or clear the filters.'} />
      <ConfirmationDialog open={Boolean(confirmation)} title={`${confirmation?.publish ? 'Publish' : 'Unpublish'} ${confirmation?.targets.length === 1 ? 'offering' : 'offerings'}?`} confirmLabel={`${confirmation?.publish ? 'Publish' : 'Unpublish'} ${confirmation?.targets.length === 1 ? 'offering' : 'offerings'}`} onConfirm={changePublication} onCancel={() => { if (!busy) { setConfirmation(null); setRequestError(null); } }} busy={busy} error={requestError ? <RequestError error={requestError} role={null} /> : null} tone={confirmation?.publish ? 'neutral' : 'danger'}>
        <p>{(confirmation?.targets.length ?? 0) === 1 ? 'Only this offering' : `Only these ${confirmation?.targets.length ?? 0} offerings`} in {formatTerm(term)} will be {confirmation?.publish ? 'published' : 'unpublished'}:</p>
        <ul>{confirmation?.targets.map((offering) => <li key={idOf(offering)}>{courseFor(offering, setup).code || idOf(offering.courseId)} / {courseFor(offering, setup).name || 'Course'} ({offering.isPublished ? 'Published' : 'Draft'})</li>)}</ul>
        {confirmation?.publish ? <p>Students will see these offerings. If any of them isn't ready, none are published.</p> : <p>Unpublishing is refused if an offering is used by students, schedules or templates.</p>}
      </ConfirmationDialog>
    </section>
  );
}
