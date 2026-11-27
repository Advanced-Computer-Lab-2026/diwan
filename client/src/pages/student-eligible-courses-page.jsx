import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { PageHeading } from '../components/page-heading.jsx';
import { useBackLink } from '../hooks/use-back-link.js';
import { ResourceState } from '../components/resource-state.jsx';
import EligibleCoursesPanel from '../components/eligible-courses-panel.jsx';
import UnsavedChangesGuard from '../components/unsaved-changes-guard.jsx';
import { useResource } from '../hooks/use-resource.js';
import { ApiError } from '../services/api.js';
import { safeResultsUrl, withResultsUrl } from '../services/student-service.js';
import { listTerms } from '../services/term-service.js';

const cairoDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
});

async function getEligibleTerms(_user, options) {
  const result = await listTerms(options);
  if (!Array.isArray(result?.data) || !Number.isInteger(result.total) || result.total < 0
    || result.data.some((term) => !term || typeof term.id !== 'string' || !term.id.trim()
      || !['Winter', 'Spring', 'Summer'].includes(term.season) || typeof term.academicYear !== 'string'
      || typeof term.termStart !== 'string' || !Number.isFinite(Date.parse(term.termStart))
      || typeof term.termEnd !== 'string' || !Number.isFinite(Date.parse(term.termEnd))
      || Date.parse(term.termEnd) < Date.parse(term.termStart))) {
    throw new ApiError('The server returned an invalid academic-term list.', 502);
  }
  return result.data;
}

export default function StudentEligibleCoursesPage() {
  const { studentId } = useParams();
  const [params, setParams] = useSearchParams();
  const returnTo = safeResultsUrl(params.get('returnTo'));
  const back = useBackLink(withResultsUrl(`/students/${encodeURIComponent(studentId)}`, returnTo), 'Back to student details');
  const { data: terms, status, error, retry } = useResource(getEligibleTerms);
  const [now] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  const ordered = [...(terms ?? [])].sort((a, b) => Date.parse(a.termStart) - Date.parse(b.termStart));
  const today = cairoDay.format(now);
  // Same rule as the server's advising term: the open term with the earliest advising deadline
  const advisingTerm = ordered.filter((term) => term.isAdvisingOpen === true)
    .sort((a, b) => Date.parse(a.advisingDeadline) - Date.parse(b.advisingDeadline))[0];
  const defaultTerm = advisingTerm
    ?? ordered.find((term) => cairoDay.format(new Date(term.termStart)) <= today && today <= cairoDay.format(new Date(term.termEnd)))
    ?? ordered.find((term) => cairoDay.format(new Date(term.termStart)) > today) ?? ordered.at(-1);
  const requestedTermId = params.get('termId') ?? defaultTerm?.id;
  const termId = /^[a-f\d]{24}$/i.test(requestedTermId ?? '') ? requestedTermId.toLowerCase() : requestedTermId;
  const selectedTerm = terms?.find((term) => term.id === termId);
  const invalidTerm = status === 'success' && params.has('termId') && !selectedTerm;

  function selectTerm(event) {
    if (saving) return;
    const next = new URLSearchParams(params);
    next.set('termId', event.target.value);
    setParams(next);
  }

  return <section className="page-stack" aria-label="Student eligible courses">
    <UnsavedChangesGuard dirty={false} busy={saving} />
    <PageHeading eyebrow="Advising system" title="Eligible courses"
      description="Review selected and eligible courses and preview their weekly slot groups in any term; permitted course and slot changes save immediately in an existing Draft."
      backTo={back.backTo} backLabel={back.backLabel} />
    {/* The rules stay one click away, so the page opens on the student and the term */}
    <details className="notice eligible-courses-rules">
      <summary>How eligibility is decided</summary>
      <p>Completed courses, mandatory courses and courses with unmet prerequisites are excluded. Prerequisites are checked against passed academic results.</p>
      <p>Eligibility uses published offerings in the selected season and the student's exact recorded major and semester cohort. No promotion to a future cohort is assumed. Closed advising deadlines do not hide this read-only list.</p>
    </details>
    <ResourceState status={status} error={error} onRetry={retry}
      empty={terms?.length === 0 && !invalidTerm} emptyTitle="No academic terms available"
      emptyDescription="Eligible courses cannot be listed until an academic term is available.">
      {terms && <>
        <section className="panel year-picker" aria-label="Eligible-course term selection">
          <label htmlFor="eligible-course-term">Academic term</label>
          <select id="eligible-course-term" value={termId ?? ''} disabled={saving} onChange={selectTerm}>
            {invalidTerm && <option value={termId}>Unavailable term{termId ? ` (${termId})` : ''}</option>}
            {ordered.map((term) => <option key={term.id} value={term.id}>{term.season} {term.academicYear}</option>)}
          </select>
          <p className="muted">All academic terms are available for read-only review, including Summer.</p>
        </section>
        {invalidTerm ? <ResourceState status="error" error={new ApiError('The selected term is unavailable. Choose another academic term.', 404)} onRetry={retry} />
          : selectedTerm && <EligibleCoursesPanel key={`${studentId}:${selectedTerm.id}`} studentId={studentId} termId={selectedTerm.id} onPendingChange={setSaving} />}
      </>}
    </ResourceState>
  </section>;
}
