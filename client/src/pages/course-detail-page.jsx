import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Pencil, Trash2 } from 'lucide-react';
import { Badge } from '../components/badge.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { deleteCourse, getCourse } from '../services/course-service.js';
import { COURSE_TYPE_LABELS, COURSE_TYPE_TONES, formatStudyPlan } from '../utils/course-format.js';
import '../styles/advisors.css';
import '../styles/courses.css';

function CourseLinks({ courses, emptyText }) {
  if (courses.length === 0) return <span className="muted">{emptyText}</span>;
  return (
    <ul className="course-link-list">
      {courses.map((course) => (
        <li key={course.id}>
          <Link className="inline-link" to={`/admin/courses/${course.id}`}>
            <span className="course-code">{course.code}</span> {course.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Detail({ label, children }) {
  return (
    <div className="detail-item">
      <dt className="detail-label">{label}</dt>
      <dd className="detail-value">{children}</dd>
    </div>
  );
}

// Req 19 (view one course) and req 21 (delete it): /admin/courses/:courseId.
export function CourseDetailPage() {
  const { courseId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [state, setState] = useState({ status: 'loading', course: null, error: null });
  // Set by the form page after saving; read once like on the catalogue page. Remembers its course,
  // so it disappears after following a prerequisite link to another course.
  const [message] = useState({ courseId, text: location.state?.message });

  useEffect(() => {
    if (location.state?.message) navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  // Following a prerequisite link reuses this page with a new courseId, so the delete state resets too.
  const loadCourse = useCallback(async () => {
    setState({ status: 'loading', course: null, error: null });
    setConfirming(false);
    setDeleteError(null);
    try {
      const { data } = await getCourse(courseId);
      setState({ status: 'ready', course: data, error: null });
    } catch (error) {
      // A malformed ID in the URL fails validation (400), which means the same as "not found" here.
      const notFound = error.status === 400 ? { status: 404, message: 'No course has this ID.' } : error;
      setState({ status: 'error', course: null, error: notFound });
    }
  }, [courseId]);

  useEffect(() => {
    loadCourse();
  }, [loadCourse]);

  async function confirmDelete() {
    setDeleting(true);
    try {
      const { data } = await deleteCourse(courseId);
      navigate('/admin/courses', { state: { message: `${data.code} ${data.name} was deleted from the catalogue.` } });
    } catch (error) {
      // 409 COURSE_IN_USE lists what still depends on the course in details.
      setDeleteError({ message: error.message, blockers: error.code === 'COURSE_IN_USE' ? error.details : [] });
      setConfirming(false);
      setDeleting(false);
    }
  }

  const { course } = state;

  return (
    <div className="page-stack">
      <PageHeading
        backTo="/admin/courses"
        backLabel="Course catalogue"
        eyebrow="Course catalogue"
        title={course ? `${course.code} ${course.name}` : 'Course details'}
        actions={
          course && (
            <>
              <Link className="button button-secondary" to={`/admin/courses/${course.id}/edit`}>
                <Pencil size={16} aria-hidden="true" />
                Edit
              </Link>
              <button
                className="button button-danger"
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setConfirming(true);
                }}
                disabled={confirming || deleting}
              >
                <Trash2 size={16} aria-hidden="true" />
                Delete
              </button>
            </>
          )
        }
      />

      {message.text && message.courseId === courseId && <div className="notice" role="status">{message.text}</div>}

      <ResourceState status={state.status} error={state.error} onRetry={loadCourse}>
        {course && (
          <>
            {confirming && (
              <div className="notice notice-warning advisor-confirm" role="alertdialog" aria-labelledby="delete-course-text">
                <p id="delete-course-text">
                  Delete <strong>{course.code} {course.name}</strong> from the catalogue? This cannot be undone.
                </p>
                <div className="advisor-confirm-actions">
                  <button className="button button-secondary" type="button" onClick={() => setConfirming(false)} disabled={deleting}>
                    Cancel
                  </button>
                  <button className="button button-danger" type="button" onClick={confirmDelete} disabled={deleting}>
                    {deleting ? 'Deleting...' : 'Delete course'}
                  </button>
                </div>
              </div>
            )}

            {deleteError && (
              <div className="form-error" role="alert">
                <p>{deleteError.message}</p>
                {deleteError.blockers.length > 0 && (
                  <ul className="course-blockers">
                    {deleteError.blockers.map((blocker) => (
                      <li key={`${blocker.source}-${blocker.id}`}>
                        {blocker.source === 'prerequisite' ? (
                          <Link className="inline-link" to={`/admin/courses/${blocker.id}`}>
                            {blocker.label}
                          </Link>
                        ) : (
                          blocker.label
                        )}{' '}
                        <span className="muted">({blocker.source})</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <section className="panel" aria-labelledby="course-details-heading">
              <div className="panel-header">
                <h2 id="course-details-heading">Course details</h2>
                <Badge tone={COURSE_TYPE_TONES[course.type]}>{COURSE_TYPE_LABELS[course.type]}</Badge>
              </div>
              <dl className="detail-grid">
                <Detail label="Code">
                  <span className="course-code">{course.code}</span>
                </Detail>
                <Detail label="Name">{course.name}</Detail>
                <Detail label="Course type">{COURSE_TYPE_LABELS[course.type]}</Detail>
                <Detail label="Credit hours">{course.creditHours}</Detail>
                <Detail label="Weekly hours (lecture / tutorial / lab)">
                  {course.lectureHours + course.tutorialHours + course.labHours > 0
                    ? `${course.lectureHours} / ${course.tutorialHours} / ${course.labHours}`
                    : 'Not specified'}
                </Detail>
                <Detail label="Major and recommended semester">{formatStudyPlan(course.studyPlan)}</Detail>
                <Detail label="Offering seasons">{course.offeringSeasons.join(', ')}</Detail>
              </dl>
            </section>

            <div className="course-relations">
              <section className="panel" aria-labelledby="prerequisites-heading">
                <h2 id="prerequisites-heading">Prerequisites</h2>
                <p className="muted">Courses a student must pass before taking {course.code}.</p>
                <CourseLinks courses={course.prerequisites} emptyText="No prerequisites." />
              </section>
              <section className="panel" aria-labelledby="required-by-heading">
                <h2 id="required-by-heading">Required by</h2>
                <p className="muted">Courses that list {course.code} as a prerequisite.</p>
                <CourseLinks courses={course.requiredBy} emptyText="No course requires it." />
              </section>
            </div>
          </>
        )}
      </ResourceState>
    </div>
  );
}
