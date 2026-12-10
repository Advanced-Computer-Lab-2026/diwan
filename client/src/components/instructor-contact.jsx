import { Mail, MapPin } from 'lucide-react';
import '../styles/instructor-contacts.css';

// Sprint 3: one lecturer's or TA's email and office
export function InstructorContact({ person }) {
  return (
    <div className="instructor-contact-details">
      {person.email ? (
        <a className="instructor-contact-line" href={`mailto:${person.email}`}><Mail size={14} aria-hidden="true" />{person.email}</a>
      ) : <span className="instructor-contact-line muted"><Mail size={14} aria-hidden="true" />Email not available</span>}
      <span className="instructor-contact-line"><MapPin size={14} aria-hidden="true" />{person.office ? `Office ${person.office}` : 'Office not available'}</span>
    </div>
  );
}

// Sprint 3: who teaches one lecture, tutorial or lab group. Older responses only carry names.
export function GroupStaff({ group }) {
  if (!group.staff) {
    return <p className="muted">Instructors: {group.instructors?.length > 0 ? group.instructors.join(', ') : 'Not assigned yet'}</p>;
  }
  if (group.staff.length === 0) return <p className="muted">Instructors: Not assigned yet</p>;
  return (
    <ul className="instructor-contact-list" aria-label={`Who teaches ${group.type.toLowerCase()} group ${group.groupNumber}`}>
      {group.staff.map((person) => (
        <li key={person.id} className="instructor-contact">
          <div className="instructor-contact-name"><strong>{person.fullName}</strong><span className="muted">{person.role}</span></div>
          <InstructorContact person={person} />
        </li>
      ))}
    </ul>
  );
}
