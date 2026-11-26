import { ArrowRight, Clock, GraduationCap, ListChecks } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeading } from '../components/page-heading.jsx';

const REQUEST_PAGES = [
  { to: '/slot-change-requests', title: 'Slot-change requests', description: 'Request a different lecture, tutorial or lab group while your schedule is open for review.', icon: ListChecks },
  { to: '/my-extra-hours-requests', title: 'Extra-hours requests', description: 'Check what your advisor requested, the decision and any payment due.', icon: Clock },
  { to: '/my-exit-exam-requests', title: 'Exit-exam requests', description: 'See the status and response for any request submitted on your behalf.', icon: GraduationCap },
];

export default function MyRequestsPage() {
  return (
    <section className="page-stack" aria-label="My requests">
      <PageHeading eyebrow="Requests" title="My requests" description="Choose a request type to see what you can do and track any existing requests." />
      <section className="panel" aria-labelledby="request-types-heading">
        <div className="panel-header"><h2 id="request-types-heading">Request types</h2></div>
        <div className="workspace-links">
          {REQUEST_PAGES.map(({ to, title, description, icon: Icon }) => (
            <Link className="workspace-link" key={to} to={to}>
              <span className="feature-icon"><Icon size={22} aria-hidden="true" /></span>
              <div><h3>{title}</h3><p>{description}</p></div>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          ))}
        </div>
      </section>
    </section>
  );
}
