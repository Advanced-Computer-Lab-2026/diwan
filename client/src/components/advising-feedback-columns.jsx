import { StarDisplay } from './star-rating.jsx';
import { formatDateTime } from '../utils/format.js';

const termLabel = (term) => `${term.season} ${term.academicYear}`;

// Sprint 3: anonymous rating rows, shared by the Coordinator's and the advisor's pages
export const FEEDBACK_COLUMNS = [
  { key: 'rating', label: 'Rating', render: (row) => <StarDisplay value={row.rating} /> },
  { key: 'comment', label: 'Comment', render: (row) => <span className="advising-feedback-comment">{row.comment || 'Not available'}</span> },
  { key: 'term', label: 'Term', render: (row) => (row.term ? termLabel(row.term) : 'Not available') },
  { key: 'updatedAt', label: 'Last changed', render: (row) => <time dateTime={row.updatedAt}>{formatDateTime(row.updatedAt)}</time> },
];
