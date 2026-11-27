import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';

export function PageHeading({ eyebrow, title, description, actions, backTo = '/', backLabel = backTo === '/' ? 'Back to overview' : 'Back' }) {
  return (
    <header className="page-heading">
      {backTo && <Link className="back-link" to={backTo}><ArrowLeft size={15} aria-hidden="true" />{backLabel}</Link>}
      <div className="page-heading-row">
        <div>
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h1>{title}</h1>
          {description && <p className="page-description">{description}</p>}
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </div>
    </header>
  );
}
