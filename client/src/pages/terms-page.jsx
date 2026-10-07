import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CalendarPlus, Pencil } from 'lucide-react';
import { Badge } from '../components/badge.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { ApiSession } from '../components/api-session.jsx';
import { listTerms } from '../services/term-service.js';
import '../styles/catalogue.css';

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const formatDate = (value) => dateFormat.format(new Date(value));

function DateRange({ from, to }) {
  return <span className="term-date-range"><time dateTime={from}>{formatDate(from)}</time><time dateTime={to}>to {formatDate(to)}</time></span>;
}

const columns = [
  { key: 'name', label: 'Term', render: (term) => <span className="course-name">{term.name}</span> },
  { key: 'termDates', label: 'Term dates', render: (term) => <DateRange from={term.termStart} to={term.termEnd} /> },
  { key: 'teaching', label: 'Teaching period', render: (term) => <DateRange from={term.teachingStart} to={term.teachingEnd} /> },
  { key: 'advisingDeadline', label: 'Advising deadline', render: (term) => <span className="term-deadline"><time dateTime={term.advisingDeadline}>{formatDate(term.advisingDeadline)}</time><Badge tone={term.isAdvisingOpen ? 'success' : 'neutral'}>{term.isAdvisingOpen ? 'Open' : 'Closed'}</Badge></span> },
  { key: 'swapDeadline', label: 'Swap deadline', render: (term) => <span className="term-deadline"><time dateTime={term.swapDeadline}>{formatDate(term.swapDeadline)}</time><Badge tone={term.isSwapOpen ? 'success' : 'neutral'}>{term.isSwapOpen ? 'Open' : 'Closed'}</Badge></span> },
  { key: 'actions', label: <span className="sr-only">Actions</span>, render: (term) => <Link className="button button-quiet" to={`/terms/${term.id}/edit`} aria-label={`Edit ${term.name}`}><Pencil size={15} aria-hidden="true" />Edit</Link> },
];

function TermList() {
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
      <PageHeading eyebrow="Administration" title="Academic terms" description="Dates use the database fields term start, term end, teaching start and teaching end. Deadlines stay open through the deadline day in Cairo." actions={<Link className="button button-primary" to="/terms/new"><CalendarPlus size={16} aria-hidden="true" />New term</Link>} />
      {message && <div className="notice" role="status">{message}</div>}
      <section className="panel">
        <ResourceState status={state.status} error={state.error} onRetry={loadTerms}>
          <DataTable columns={columns} rows={state.terms} caption="Academic terms" emptyTitle="No academic terms yet" emptyDescription="The seed does not create terms. Add the first one here." />
        </ResourceState>
      </section>
    </div>
  );
}

export default function TermsPage() {
  return <ApiSession>{(user) => (user.role === 'admin' ? <TermList /> : <p className="form-error">Only an administrator can manage terms.</p>)}</ApiSession>;
}
