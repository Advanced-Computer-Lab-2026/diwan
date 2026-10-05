import { ArrowRight, Blocks } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/auth-context.jsx';
import { plannedModules } from '../config/navigation.js';
import { PageHeading } from '../components/page-heading.jsx';
import { Badge } from '../components/badge.jsx';
import StatusPage from './status-page.jsx';

export default function PlannedPage() {
  const { moduleId } = useParams();
  const { user } = useAuth();
  const module = plannedModules.find((entry) => entry.id === moduleId);
  if (!module) return <StatusPage />;
  if (!module.roles.includes(user.role)) return <StatusPage denied />;
  return <section className="page-stack"><PageHeading eyebrow="Your academic workspace" title={module.title} description={module.description} backTo="/" backLabel="Back to overview" actions={<Badge tone="warning">Planned module</Badge>} /><div className="panel planned-state"><span className="feature-icon"><Blocks size={32} /></span><h2>Coming soon</h2><p>This module is under construction. You can continue using the available pages from your home page.</p><Link className="button button-primary" to="/">Back to overview<ArrowRight size={16} aria-hidden="true" /></Link></div></section>;
}
