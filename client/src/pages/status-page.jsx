import { ArrowLeft, FileQuestion, ShieldX } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function StatusPage({ denied = false }) {
  return <section className="panel resource-state status-page"><span className="eyebrow">{denied ? 'Permission boundary' : 'Page not found'}</span>{denied ? <ShieldX size={40} /> : <FileQuestion size={40} />}<h1>{denied ? 'This page is not available to your role.' : 'We could not find that page.'}</h1><p>{denied ? 'Advising students can view only their own academic records. Advisors and Coordinators can view advising records. Other roles do not have academic-history access.' : 'The address may be incorrect or the page may have moved. Return to your home page to continue.'}</p><Link className="button button-primary" to="/"><ArrowLeft size={16} />Back to overview</Link></section>;
}
