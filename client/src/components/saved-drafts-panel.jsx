import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DataTable } from './data-table.jsx';
import { ResourceState } from './resource-state.jsx';
import { StatusBadge } from './status-badge.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getStudentSavedDrafts } from '../services/saved-draft-service.js';
import { safeResultsUrl } from '../services/student-service.js';
import { formatDateTime } from '../utils/format.js';

// Req 74: preserve the saved term, including closed historical drafts.
export default function SavedDraftsPanel({ studentId, returnTo }) {
  const { data, status, error, retry } = useResource(getStudentSavedDrafts, [studentId]);
  const columns = [
    { key: 'term', label: 'Academic term', render: (draft) => draft.term ? `${draft.term.season} ${draft.term.academicYear}` : 'Not available' },
    { key: 'status', label: 'Status', render: (draft) => <StatusBadge status={draft.status} /> },
    { key: 'version', label: 'Revision', render: (draft) => draft.version ?? 'Not available' },
    { key: 'lastSavedAt', label: 'Last saved', render: (draft) => draft.lastSavedAt === null ? 'Not available' : <time dateTime={draft.lastSavedAt}>{formatDateTime(draft.lastSavedAt)}</time> },
    { key: 'actions', label: 'Actions', render: (draft) => <>
      {draft.term ? <Link className="button button-quiet" to={`/eligible-courses/${encodeURIComponent(studentId)}?${new URLSearchParams({ termId: draft.term.id, returnTo: safeResultsUrl(returnTo) })}`}>
        {draft.canEdit ? 'Continue draft' : 'View draft'}<ArrowRight size={15} aria-hidden="true" />
      </Link> : <span className="button button-quiet" role="link" aria-disabled="true">View draft<ArrowRight size={15} aria-hidden="true" /></span>}
      {!draft.term && <p className="muted">The saved term is unavailable. This draft cannot be opened.</p>}
      {draft.editBlockingReasons.length > 0 && <ul>{draft.editBlockingReasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>}
    </> },
  ];

  return <ResourceState status={status} error={error} onRetry={retry}>
    {data && <section className="panel" aria-label="Saved drafts">
      <div className="panel-header"><h2>Saved drafts</h2></div>
      <p className="muted">Continue an incomplete draft in its saved academic term. Closed drafts remain available to view.</p>
      {data.items.length > 0 ? <DataTable columns={columns} rows={data.items} caption="Saved drafts" /> : <>
        <h3>No saved drafts yet</h3>
        <p className="muted">Saved drafts appear here after a draft schedule is created for this student.</p>
      </>}
    </section>}
  </ResourceState>;
}
