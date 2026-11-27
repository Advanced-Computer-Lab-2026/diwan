import { useId } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getLecturePairingSetup, listLecturePairingOfferings } from '../services/lecture-pairing-service.js';
import { findOfferingClashes } from '../utils/offering-schedule.js';
import '../styles/lecture-pairings.css';

const idOf = (record) => String(record?._id ?? record?.id ?? record ?? '');
const termName = (term) => (term ? `${term.season} ${term.academicYear}` : 'Not available');

function unpairedCount(offering) {
  return (offering.slots ?? []).filter((slot) => slot.type !== 'Lecture' && slot.lectureGroup == null).length;
}

const columns = (termId) => [
  {
    key: 'course',
    label: 'Course',
    render: (offering) => <><span className="course-code">{offering.courseId?.code ?? 'Not available'}</span> {offering.courseId?.name}</>,
  },
  { key: 'groups', label: 'Groups', render: (offering) => `${offering.slots?.length ?? 0} groups` },
  {
    key: 'status',
    label: 'Pairing',
    render: (offering) => {
      const clashes = findOfferingClashes(offering.slots).length;
      const unpaired = unpairedCount(offering);
      if (clashes) return <Badge tone="danger">{clashes === 1 ? '1 time conflict' : `${clashes} time conflicts`}</Badge>;
      if (unpaired) return <Badge tone="warning">{unpaired} not paired</Badge>;
      return <Badge tone="success">Paired</Badge>;
    },
  },
  {
    key: 'open',
    label: <span className="sr-only">Open</span>,
    render: (offering) => (
      <Link className="button button-quiet" to={`/lecture-pairings/${idOf(offering)}?${new URLSearchParams({ term: termId })}`} aria-label={`Open pairing for ${offering.courseId?.code ?? 'offering'}`}>
        Open<ArrowRight size={15} aria-hidden="true" />
      </Link>
    ),
  },
];

function TermOfferings({ termId }) {
  const { data, status, error, retry } = useResource(listLecturePairingOfferings, [termId]);
  return (
    <ResourceState status={status} error={error} onRetry={retry}>
      {data && (
        <DataTable
          columns={columns(termId)}
          rows={data}
          rowTo={(offering) => `/lecture-pairings/${idOf(offering)}?${new URLSearchParams({ term: termId })}`}
          rowKey="_id"
          caption="Course offerings and their lecture pairing"
          emptyTitle="No course offerings yet"
          emptyDescription="Offerings appear here once the Administrator adds them to this term."
        />
      )}
    </ResourceState>
  );
}

// /lecture-pairings (sprint 1 feedback: the Coordinator pairs tutorials and labs with lecture groups)
export default function LecturePairingsPage() {
  const termSelectId = useId();
  const [params, setParams] = useSearchParams();
  const { data, status, error, retry } = useResource(getLecturePairingSetup);
  const terms = data?.terms ?? [];
  const term = terms.find((record) => idOf(record) === params.get('term')) ?? terms[0];

  return (
    <section className="page-stack" aria-label="Lecture pairing">
      <PageHeading
        eyebrow="Scheduling"
        title="Lecture pairing"
        description="Choose which lecture group each tutorial and lab group attends. The Administrator sets the times and rooms."
        backTo="/"
        backLabel="Back to overview"
      />
      <ResourceState status={status} error={error} onRetry={retry} empty={status === 'success' && !terms.length} emptyTitle="No academic terms yet" emptyDescription="Terms appear here once the Administrator adds them.">
        {term && (
          <section className="panel">
            <div className="lecture-pairing-term">
              <label htmlFor={termSelectId}>Academic term</label>
              <select id={termSelectId} value={idOf(term)} onChange={(event) => setParams({ term: event.target.value })}>
                {terms.map((record) => <option key={idOf(record)} value={idOf(record)}>{termName(record)}</option>)}
              </select>
            </div>
            <TermOfferings key={idOf(term)} termId={idOf(term)} />
          </section>
        )}
      </ResourceState>
    </section>
  );
}
