import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeading } from '../components/page-heading.jsx';
import { getNavigation } from '../config/navigation.js';
import { useAuth } from '../context/auth-context.jsx';

const SHORTCUTS = {
  'advising-student': ['/schedule', '/my-requests', '/scheduling-preferences'],
  'normal-student': ['/schedule', '/swaps'],
  advisor: ['/students', '/slot-change-requests', '/graduation-plans'],
  coordinator: ['/workflow-dashboard', '/students', '/schedule-templates', '/advisor-assignments'],
  administrator: ['/students', '/course-offerings', '/user-accounts', '/financial-records'],
};

const DETAILS = {
  '/schedule': 'See your classes, registered courses and days off.',
  '/my-requests': 'Ask for a slot change or check extra-hours and exit-exam decisions.',
  '/scheduling-preferences': 'Set the days, times and groups that work best for you.',
  '/swaps': 'Find a compatible group or check your swap requests.',
  '/students': 'Search, filter and open student records.',
  '/slot-change-requests': 'Review and decide requests from your assigned students.',
  '/graduation-plans': 'Open drafts and track submitted plans.',
  '/workflow-dashboard': 'See which students and requests are waiting for action.',
  '/schedule-templates': 'Build weekly group schedules from published offerings.',
  '/advisor-assignments': 'Assign an advisor or reassign students who need one.',
  '/course-offerings': 'Manage teaching groups and publish offerings by term.',
  '/user-accounts': 'Review student and staff accounts.',
  '/financial-records': 'Review payments, deferred charges and reversal requests.',
};

export default function OverviewPage() {
  const { user } = useAuth();
  const navigation = getNavigation(user);
  const shortcuts = (SHORTCUTS[user.role] ?? []).map((path) => navigation.find((item) => item.to === path)).filter(Boolean);

  return (
    <section className="page-stack" aria-label="Overview">
      <PageHeading backTo={null} eyebrow="Workspace" title={`Welcome, ${user.fullName.split(' ')[0]}.`} description="Start with a common task or use the sidebar to find the rest of your workspace." />
      <section className="panel" aria-labelledby="shortcut-heading">
        <div className="panel-header"><h2 id="shortcut-heading">Quick access</h2></div>
        <div className="workspace-links">
          {shortcuts.map(({ to, title, icon: Icon }) => (
            <Link className="workspace-link" key={to} to={to}>
              <span className="feature-icon"><Icon size={22} aria-hidden="true" /></span>
              <div><h3>{title}</h3><p>{DETAILS[to]}</p></div>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          ))}
        </div>
      </section>
    </section>
  );
}
