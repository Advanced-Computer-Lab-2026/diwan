import { ArrowRight, Pencil } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getTerm } from '../services/term-service.js';
import { formatDate } from '../utils/format.js';
import '../styles/catalogue.css';

const DATES = [
  { name: 'termStart', label: 'Term start' },
  { name: 'termEnd', label: 'Term end' },
  { name: 'teachingStart', label: 'Teaching start' },
  { name: 'teachingEnd', label: 'Teaching end' },
];

const loadTerm = (user, termId) => getTerm(termId);

function DateValue({ value }) {
  return value ? <time dateTime={value}>{formatDate(value)}</time> : 'Not available';
}

function Deadline({ label, value, isOpen }) {
  return (
    <div className="detail-item">
      <dt className="detail-label">{label}</dt>
      <dd className="detail-value term-deadline"><DateValue value={value} /><Badge tone={isOpen ? 'success' : 'neutral'}>{isOpen ? 'Open' : 'Closed'}</Badge></dd>
    </div>
  );
}

// /terms/:termId: one academic term's dates and deadlines (sprint 1 feedback: terms are viewable)
export default function TermDetailPage() {
  const { termId } = useParams();
  const { data, status, error, retry } = useResource(loadTerm, [termId]);
  const term = data?.data;

  return (
    <section className="page-stack" aria-label="Academic term">
      <PageHeading
        eyebrow="Administration"
        title={term?.name ?? 'Academic term'}
        description="Dates are Cairo calendar days. Deadlines stay open through the deadline day."
        backTo="/terms"
        backLabel="Back to academic terms"
        actions={term && <Link className="button button-primary" to={`/terms/${termId}/edit`}><Pencil size={16} aria-hidden="true" />Edit term</Link>}
      />
      <ResourceState status={status} error={error} onRetry={retry}>
        {term && (
          <>
            <section className="panel">
              <div className="panel-header"><h2>Term details</h2></div>
              <dl className="detail-grid">
                <div className="detail-item"><dt className="detail-label">Academic year</dt><dd className="detail-value">{term.academicYear ?? 'Not available'}</dd></div>
                <div className="detail-item"><dt className="detail-label">Season</dt><dd className="detail-value">{term.season ?? 'Not available'}</dd></div>
                {DATES.map(({ name, label }) => (
                  <div className="detail-item" key={name}><dt className="detail-label">{label}</dt><dd className="detail-value"><DateValue value={term[name]} /></dd></div>
                ))}
                <Deadline label="Advising deadline" value={term.advisingDeadline} isOpen={term.isAdvisingOpen} />
                <Deadline label="Swap deadline" value={term.swapDeadline} isOpen={term.isSwapOpen} />
              </dl>
            </section>
            <section className="panel">
              <div className="panel-header"><h2>Course offerings</h2></div>
              <p className="muted">See and publish the courses offered in this term.</p>
              <Link className="button button-secondary" to={`/course-offerings?term=${encodeURIComponent(termId)}`}>View course offerings<ArrowRight size={16} aria-hidden="true" /></Link>
            </section>
          </>
        )}
      </ResourceState>
    </section>
  );
}
