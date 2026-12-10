import { FEEDBACK_COLUMNS } from '../components/advising-feedback-columns.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StarDisplay } from '../components/star-rating.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getReceivedAdvisingFeedback } from '../services/advising-feedback-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/advising-feedback.css';

// /received-advising-feedback (Sprint 3): the advisor's own anonymous ratings
export default function ReceivedAdvisingFeedbackPage() {
  const { data, status, error, retry } = useResource(getReceivedAdvisingFeedback, []);
  const remaining = data ? data.minimumRatings - data.summary.count : 0;

  return (
    <section className="page-stack" aria-label="My feedback">
      <PageHeading
        eyebrow="Advising system"
        title="My feedback"
        description={`Your advising students rate you once their schedule is processed. You see the ratings, without names, once ${data?.minimumRatings ?? 3} students have rated you.`}
        backTo="/"
        backLabel="Back to overview"
      />
      <ResourceState status={status} error={error} onRetry={retry}>
        {data && !data.visible && (
          <section className="panel resource-state" role="status">
            <h2>Feedback appears once {data.minimumRatings} students have rated you</h2>
            <p>{data.summary.count === 0
              ? 'No student has rated your advising yet.'
              : `${data.summary.count} ${data.summary.count === 1 ? 'student has' : 'students have'} rated you so far. ${remaining} more ${remaining === 1 ? 'rating is' : 'ratings are'} needed, so no comment can be traced back to one student.`}</p>
          </section>
        )}
        {data?.visible && (
          <>
            <section className="panel">
              <h2>Summary</h2>
              <dl className="metric-grid">
                <div className="metric"><dt className="detail-label">Average rating</dt><dd><StarDisplay value={data.summary.average} /></dd></div>
                <div className="metric"><dt className="detail-label">Ratings</dt><dd>{data.summary.count}</dd></div>
                <div className="metric"><dt className="detail-label">Latest rating</dt><dd><time dateTime={data.summary.latestAt}>{formatDateTime(data.summary.latestAt)}</time></dd></div>
              </dl>
            </section>
            <section className="panel">
              <h2>Ratings and comments</h2>
              <DataTable columns={FEEDBACK_COLUMNS} rows={data.items} caption="Ratings you received" />
            </section>
          </>
        )}
      </ResourceState>
    </section>
  );
}
