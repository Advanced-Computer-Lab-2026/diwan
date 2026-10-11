import { ArrowRight, CheckCircle2, CircleDashed, Layers3 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/auth-context.jsx';
import { getNavigation } from '../config/navigation.js';
import { PageHeading } from '../components/page-heading.jsx';
import { Badge } from '../components/badge.jsx';
import { ROLE_LABELS } from '../services/access.js';

export default function OverviewPage() {
  const { user } = useAuth();
  const navigation = getNavigation(user);
  const available = navigation.filter((item) => item.to !== '/' && !item.planned);
  const planned = navigation.filter((item) => item.planned);

  return (
    <section className="page-stack">
      <PageHeading eyebrow="Your academic workspace" title={`Welcome, ${user.fullName.split(' ')[0]}.`} description="A clearer view of your academic journey starts here." actions={<Badge tone="info">{ROLE_LABELS[user.role]}</Badge>} />
      <section className="overview-hero">
        <div><p className="eyebrow">YOUR NEXT STEP STARTS HERE.</p><h2>Your academic year,<br /><em>at a glance.</em></h2><p>Keep your profile, courses and academic records together. Find what you need and focus on what comes next.</p><Link className="button button-light" to={available.at(-1).to}>Open your workspace<ArrowRight size={17} aria-hidden="true" /></Link></div>
        <div className="hero-diagram" aria-hidden="true"><span className="diagram-orbit" /><div className="diagram-core"><Layers3 size={38} strokeWidth={1.2} /><span>diwan</span></div><span className="diagram-tag tag-one">People</span><span className="diagram-tag tag-two">Academic records</span><span className="diagram-tag tag-three">Your workspace</span></div>
      </section>
      <section aria-labelledby="available-heading">
        <div className="section-heading"><div><p className="eyebrow">Ready to explore</p><h2 id="available-heading">Your workspace</h2></div><span className="muted">Available pages</span></div>
        <div className="workspace-links">{available.map((item) => { const Icon = item.icon; return <Link className="workspace-link" key={item.to} to={item.to}><span className="feature-icon"><Icon size={22} strokeWidth={1.6} /></span><div><h3>{item.title}</h3><p>{item.to === '/profile' ? 'Your account and role-specific information.' : item.to === '/students' ? 'Search, filter and open student records.' : item.to === '/notifications' ? 'Updates for your account.' : item.to === '/catalogue' ? 'Create, update and delete catalogue courses.' : item.to === '/terms' ? 'Set term dates, teaching periods and deadlines.' : 'Academic records will be available when connected.'}</p></div><ArrowRight size={18} aria-hidden="true" /></Link>; })}</div>
      </section>
      <div className="overview-bottom">
        <section className="panel" aria-labelledby="foundation-heading"><p className="eyebrow">Make it your workspace</p><h2 id="foundation-heading">Everything in its place</h2><ul className="foundation-list"><li><CheckCircle2 size={18} />Your profile and account information</li><li><CheckCircle2 size={18} />Clear navigation for your academic tasks</li><li><CheckCircle2 size={18} />Easy-to-find records and downloads</li></ul><p className="muted">Use the sidebar to move between pages. Each detail page has a link back, so you can always find your way.</p></section>
        <section className="panel" aria-labelledby="planned-heading"><p className="eyebrow">Looking ahead</p><h2 id="planned-heading">Coming soon</h2><p className="muted">These modules are under construction.</p><div className="planned-links">{planned.map((item) => <Link key={item.to} to={item.to}><CircleDashed size={16} aria-hidden="true" />{item.title}<ArrowRight size={14} aria-hidden="true" /></Link>)}</div></section>
      </div>
    </section>
  );
}
