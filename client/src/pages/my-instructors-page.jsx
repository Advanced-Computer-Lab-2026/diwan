import { Link } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import { DataTable } from '../components/data-table.jsx';
import { InstructorContact } from '../components/instructor-contact.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getMySchedule } from '../services/schedule-service.js';
import { contactsFromSchedule } from '../utils/instructor-contacts.js';
import '../styles/instructor-contacts.css';

const COLUMNS = [
  {
    key: 'person',
    label: 'Instructor',
    render: (contact) => <><strong>{contact.fullName}</strong><div className="muted">{contact.roles.join(', ')}</div></>,
  },
  {
    key: 'teaches',
    label: 'Teaches you',
    render: (contact) => (
      <ul className="instructor-contacts-teaches">
        {contact.teaches.map((group) => (
          <li key={`${group.code}-${group.type}-${group.groupNumber}`}><span className="course-code">{group.code}</span> {group.type} group {group.groupNumber}</li>
        ))}
      </ul>
    ),
  },
  { key: 'contact', label: 'Email and office', render: (contact) => <InstructorContact person={contact} /> },
];

// /my-instructors (Sprint 3): every lecturer and TA of the student's courses this term
export default function MyInstructorsPage() {
  const { data, status, error, retry } = useResource(getMySchedule, []);
  // No schedule yet (or not ready for an advising student) is an empty state, not an error
  const notYet = status === 'error' && error?.status === 404;
  const contacts = data ? contactsFromSchedule(data.courses) : [];

  return (
    <section className="page-stack" aria-label="My instructors">
      <PageHeading
        eyebrow="Academic"
        title="My instructors"
        description="The lecturers and TAs of your groups this term, with their email and office. Your tutorial or lab TA is the one assigned to your group."
        backTo="/"
        backLabel="Back to overview"
        actions={<Link className="button button-secondary" to="/schedule"><CalendarDays size={16} aria-hidden="true" />Weekly schedule</Link>}
      />
      <ResourceState
        status={notYet ? 'success' : status}
        error={error}
        onRetry={retry}
        empty={notYet || (Boolean(data) && contacts.length === 0)}
        emptyTitle="No instructors yet"
        emptyDescription={notYet ? `${error.message}. Your instructors are listed once you have a schedule.` : 'Instructors appear here once your courses have lecturers and TAs assigned.'}
      >
        {data && (
          <section className="panel">
            <h2>{data.term.season} {data.term.academicYear}</h2>
            <p className="muted">Select a class in your weekly schedule to see who teaches that group.</p>
            <DataTable caption={`Your instructors in ${data.term.season} ${data.term.academicYear}`} columns={COLUMNS} rows={contacts} />
          </section>
        )}
      </ResourceState>
    </section>
  );
}
