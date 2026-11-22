import { CircleAlert, Inbox, LoaderCircle } from 'lucide-react';
import { Link } from 'react-router-dom';

export function ResourceState({ status, error, onRetry, empty = false, emptyTitle = 'Nothing here yet', emptyDescription = 'No data is available.', children }) {
  if (status === 'loading') return (
    <div className="panel resource-state" role="status" aria-live="polite">
      <LoaderCircle className="spinner" size={30} aria-hidden="true" /><h2>Loading records</h2>
      <p>Getting the information for this page.</p>
    </div>
  );
  if (status === 'error') return (
    <div className="panel resource-state" role="alert">
      <CircleAlert size={30} aria-hidden="true" />
      <h2>{error?.status === 403 ? 'Access not permitted' : error?.status === 404 ? 'Record not found' : 'We could not load this page'}</h2>
      <p>{error?.message || 'Please try again.'}</p>
      <div className="button-row">
        {onRetry && <button type="button" className="button button-primary" onClick={onRetry}>Try again</button>}
        <Link className="button button-secondary" to="/">Back to overview</Link>
      </div>
    </div>
  );
  if (empty) return (
    <div className="panel resource-state" role="status"><Inbox size={30} aria-hidden="true" /><h2>{emptyTitle}</h2><p>{emptyDescription}</p></div>
  );
  return children;
}
