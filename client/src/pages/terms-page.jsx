import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CalendarPlus, Pencil } from 'lucide-react';
import { Badge } from '../components/badge.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { listTerms } from '../services/term-service.js';
import '../styles/terms.css';

// Term dates are stored as UTC midnight, so formatting in UTC shows the day the admin picked.
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const formatDate = (value) => dateFormat.format(new Date(value));

function DateRange({ from, to }) {
  return (
    <span className="term-date-range">
      <time dateTime={from}>{formatDate(from)}</time>
      <time dateTime={to}>to {formatDate(to)}</time>
    </span>
  );
}

function Deadline({ date, isOpen }) {
  return (
    <span className="term-deadline">
      <time dateTime={date}>{formatDate(date)}</time>
      <Badge tone={isOpen ? 'success' : 'neutral'}>{isOpen ? 'Open' : 'Closed'}</Badge>
    </span>
  );
}

const columns = [
  { key: 'name', label: 'Term', render: (term) => <span className="course-name">{term.name}</span> },
  { key: 'termDates', label: 'Term dates', render: (term) => <DateRange from={term.startDate} to={term.endDate} /> },
  {
    key: 'teaching',
    label: 'Teaching period',
    render: (term) => <DateRange from={term.teachingStartDate} to={term.teachingEndDate} />,
  },
  {
    key: 'advisingDeadline',
    label: 'Advising deadline',
    render: (term) => <Deadline date={term.advisingDeadline} isOpen={term.isAdvisingOpen} />,
  },
  {
    key: 'swapDeadline',
    label: 'Swap deadline',
    render: (term) => <Deadline date={term.swapDeadline} isOpen={term.isSwapOpen} />,
  },
  {
    key: 'actions',
    label: <span className="sr-only">Actions</span>,
    render: (term) => (
      <Link className="button button-quiet" to={`/admin/terms/${term.id}/edit`} aria-label={`Edit ${term.name}`}>
        <Pencil size={15} aria-hidden="true" />
        Edit
      </Link>
    ),
  },
];

// Reqs 16-17: the Administrator's list of academic terms, with links to create and edit them.
export function TermsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [state, setState] = useState({ status: 'loading', terms: [], error: null });
  // Set by the form page after a successful save. Read once, then removed from the history entry,
  // otherwise refreshing the page or coming back to it would show the message again.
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

  useEffect(() => {
    loadTerms();
  }, [loadTerms]);

  return (
    <div className="page-stack">
      <PageHeading
        eyebrow="Administration"
        title="Academic terms"
        description="Each term's dates and deadlines control when advising, schedule swaps and teaching happen across the system."
        actions={
          <Link className="button button-primary" to="/admin/terms/new">
            <CalendarPlus size={16} aria-hidden="true" />
            New term
          </Link>
        }
      />

      {message && <div className="notice" role="status">{message}</div>}

      <section className="panel" aria-labelledby="term-list-heading">
        <div className="panel-header">
          <div>
            <h2 id="term-list-heading">All terms</h2>
            <p className="muted">
              {state.status === 'ready' ? `${state.terms.length} term(s), newest first` : 'Newest first'}
            </p>
          </div>
        </div>

        <ResourceState status={state.status} error={state.error} onRetry={loadTerms}>
          <DataTable
            columns={columns}
            rows={state.terms}
            caption="Academic terms"
            emptyTitle="No academic terms yet"
            emptyDescription="Create the first term to set its dates and deadlines."
          />
        </ResourceState>
      </section>
    </div>
  );
}
