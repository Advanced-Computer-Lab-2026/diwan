import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, CalendarPlus, Pencil } from 'lucide-react';
import { Badge } from '../components/badge.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { listTerms } from '../services/term-service.js';
import '../styles/catalogue.css';

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' });
const formatDate = (value) => dateFormat.format(new Date(value));

function DateRange({ from, to }) {
  return <span className="term-date-range"><time dateTime={from}>{formatDate(from)}</time><time dateTime={to}>to {formatDate(to)}</time></span>;
}

const columns = [
  { key: 'name', label: 'Term', render: (term) => <Link className="course-name" to={`/terms/${term.id}`}>{term.name}</Link> },
  { key: 'termDates', label: 'Term dates', render: (term) => <DateRange from={term.termStart} to={term.termEnd} /> },
  { key: 'teaching', label: 'Teaching period', render: (term) => <DateRange from={term.teachingStart} to={term.teachingEnd} /> },
  { key: 'advisingDeadline', label: 'Advising deadline', render: (term) => <span className="term-deadline"><time dateTime={term.advisingDeadline}>{formatDate(term.advisingDeadline)}</time><Badge tone={term.isAdvisingOpen ? 'success' : 'neutral'}>{term.isAdvisingOpen ? 'Open' : 'Closed'}</Badge></span> },
  { key: 'swapDeadline', label: 'Swap deadline', render: (term) => <span className="term-deadline"><time dateTime={term.swapDeadline}>{formatDate(term.swapDeadline)}</time><Badge tone={term.isSwapOpen ? 'success' : 'neutral'}>{term.isSwapOpen ? 'Open' : 'Closed'}</Badge></span> },
  { key: 'actions', label: <span className="sr-only">Actions</span>, render: (term) => <span className="term-row-actions"><Link className="button button-quiet" to={`/terms/${term.id}/edit`} aria-label={`Edit ${term.name}`}><Pencil size={15} aria-hidden="true" />Edit</Link><Link className="button button-quiet" to={`/terms/${term.id}`} aria-label={`View ${term.name}`}>View<ArrowRight size={15} aria-hidden="true" /></Link></span> },
];

export default function TermsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [state, setState] = useState({ status: 'loading', terms: [], error: null });
  const [message] = useState(location.state?.message);

  useEffect(() => {
    if (location.state?.message) navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  const loadTerms = useCallback(async () => {
    setState((current) => ({ ...current, status: 'loading' }));
    try {
      const { data } = await listTerms();
      setState({ status: 'ready', terms: data, error: null });
    } catch (error) {
      setState({ status: 'error', terms: [], error });
    }
  }, []);

  useEffect(() => { loadTerms(); }, [loadTerms]);

  return (
    <div className="page-stack">
      <PageHeading eyebrow="Administration" title="Academic terms" description="Set each term's dates, teaching period and deadlines. A deadline stays open until the end of the deadline day, Cairo time." actions={<Link className="button button-primary" to="/terms/new"><CalendarPlus size={16} aria-hidden="true" />New term</Link>} />
      {message && <div className="notice" role="status">{message}</div>}
      <section className="panel">
        <ResourceState status={state.status} error={state.error} onRetry={loadTerms}>
          <DataTable columns={columns} rows={state.terms} rowTo={(term) => `/terms/${term.id}`} caption="Academic terms" emptyTitle="No academic terms yet" emptyDescription="Add the first academic term here." />
        </ResourceState>
      </section>
    </div>
  );
}
