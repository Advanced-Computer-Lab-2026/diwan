import { useState } from 'react';
import { flushSync } from 'react-dom';
import { Send } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import UnsavedChangesGuard from '../components/unsaved-changes-guard.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { createExtraHoursRequest, getExtraHoursOptions } from '../services/extra-hours-service.js';
import { formatCreditHours, formatEgp } from '../utils/format.js';
import '../styles/catalogue.css';
import '../styles/extra-hours-requests.css';

// /students/:studentId/extra-hours-requests/new (req 83)
export default function ExtraHoursRequestFormPage() {
  const { studentId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data, status, error, retry } = useResource(getExtraHoursOptions, [studentId]);
  const [courseIds, setCourseIds] = useState([]);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState(null);

  const options = data?.options;
  const courses = options?.courses ?? [];
  const chosen = courses.filter(({ id }) => courseIds.includes(id));
  const requestedHours = chosen.reduce((total, course) => total + course.creditHours, 0);
  const totalCost = chosen.reduce((total, course) => total + course.creditHours * course.pricePerHour, 0);
  const totalHours = (options?.selectedHours ?? 0) + (options?.activeRequestedHours ?? 0) + requestedHours;

  function toggle(id) {
    setCourseIds(courseIds.includes(id) ? courseIds.filter((courseId) => courseId !== id) : [...courseIds, id]);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    if (courseIds.length === 0) {
      setFormError('Select at least one course.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const { request } = await createExtraHoursRequest(user, { studentId, courseIds, note });
      // Clear the unsaved-changes guard before leaving
      flushSync(() => {
        setSaved(true);
        setSubmitting(false);
      });
      navigate(`/extra-hours-requests/${request.id}`);
    } catch (problem) {
      setFormError(problem.message);
      setSubmitting(false);
    }
  }

  const columns = [
    {
      key: 'include',
      label: 'Request',
      render: (course) => <input type="checkbox" aria-label={`Request ${course.code}`} checked={courseIds.includes(course.id)} disabled={submitting} onChange={() => toggle(course.id)} />,
    },
    { key: 'code', label: 'Code', render: (course) => <span className="course-code">{course.code}</span> },
    { key: 'name', label: 'Course' },
    { key: 'hours', label: 'Credit hours', render: (course) => formatCreditHours(course.creditHours) },
    { key: 'type', label: 'Type', render: (course) => (course.isRepeated ? 'Repeated' : 'New') },
    { key: 'price', label: 'Price per hour', render: (course) => formatEgp(course.pricePerHour) },
  ];

  const backTo = `/students/${encodeURIComponent(studentId)}/advising-schedule`;

  return (
    <section className="page-stack" aria-label="New extra-hours request">
      <UnsavedChangesGuard dirty={!saved && (courseIds.length > 0 || note !== '')} busy={submitting} />
      <PageHeading
        eyebrow="Requests"
        title={options ? `Request extra hours for ${options.student.fullName}` : 'Request extra hours'}
        description="Probation students cannot receive extra hours, and nobody may exceed 34 total hours."
        backTo={backTo}
        backLabel="Back to draft schedule"
      />
      <ResourceState status={status} error={error} onRetry={retry}>
        {options && (
          <form className="panel course-form" onSubmit={handleSubmit} noValidate>
            {formError && <div className="form-error" role="alert">{formError}</div>}
            {options.isProbation && <div className="form-error" role="alert">This student is on probation and cannot receive extra hours.</div>}
            <dl className="metric-grid">
              <div><dt className="detail-label">Allowed hours</dt><dd className="detail-value">{options.allowedHours == null ? 'Not available' : formatCreditHours(options.allowedHours)}</dd></div>
              <div><dt className="detail-label">Maximum total</dt><dd className="detail-value">{options.maximumHours == null ? 'Not available' : formatCreditHours(options.maximumHours)}</dd></div>
              <div><dt className="detail-label">Total with this request</dt><dd className="detail-value">{formatCreditHours(totalHours)}</dd></div>
              <div><dt className="detail-label">Total cost</dt><dd className="detail-value">{formatEgp(totalCost)}</dd></div>
            </dl>
            <DataTable
              caption="Courses that can be requested"
              columns={columns}
              rows={courses}
              emptyTitle="No courses can be requested yet"
              emptyDescription="Courses appear here when they have a published offering in this term."
            />
            <label htmlFor="extra-hours-note">Note (optional)</label>
            <textarea id="extra-hours-note" className="extra-hours-request-note" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
            <div className="course-form-actions">
              <Link className="button button-secondary" to={backTo}>Cancel</Link>
              <button className="button button-primary" type="submit" disabled={submitting || options.isProbation}><Send size={16} aria-hidden="true" />{submitting ? 'Sending...' : 'Send request'}</button>
            </div>
          </form>
        )}
      </ResourceState>
    </section>
  );
}
