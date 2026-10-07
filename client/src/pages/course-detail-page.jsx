import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Pencil, Trash2 } from 'lucide-react';
import { Badge } from '../components/badge.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { ApiSession } from '../components/api-session.jsx';
import { deleteCourse, getCourse } from '../services/course-service.js';
import { COURSE_TYPE_LABELS, COURSE_TYPE_TONES, formatStudyPlan } from '../utils/course-format.js';
import '../styles/catalogue.css';

function CourseLinks({ courses, emptyText }) {
  if (courses.length === 0) return <span className="muted">{emptyText}</span>;
  return (
    <ul className="course-link-list">
      {courses.map((course) => (
        <li key={course.id}><Link className="inline-link" to={`/catalogue/${course.id}`}><span className="course-code">{course.code}</span> {course.name}</Link></li>
      ))}
    </ul>
  );
}

function Detail({ label, children }) {
  return <div className="detail-item"><dt className="detail-label">{label}</dt><dd className="detail-value">{children}</dd></div>;
}

function CourseDetails({ canEdit }) {
  const { courseId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [state, setState] = useState({ status: 'loading', course: null, error: null });
  const [message] = useState({ courseId, text: location.state?.message });
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  useEffect(() => {
    if (location.state?.message) navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  const loadCourse = useCallback(async () => {
    setState({ status: 'loading', course: null, error: null });
    setConfirming(false);
    setDeleteError(null);
    try {
      const { data } = await getCourse(courseId);
      setState({ status: 'ready', course: data, error: null });
    } catch (error) {
      const notFound = error.status === 400 ? { status: 404, message: 'No course has this ID.' } : error;
      setState({ status: 'error', course: null, error: notFound });
    }
  }, [courseId]);

  useEffect(() => { loadCourse(); }, [loadCourse]);

  async function confirmDelete() {
    setDeleting(true);
    try {
      const { data } = await deleteCourse(courseId);
      navigate('/catalogue', { state: { message: `${data.code} ${data.name} was deleted from the catalogue.` } });
    } catch (error) {
      setDeleteError({ message: error.message, blockers: error.code === 'COURSE_IN_USE' ? error.details : [] });
      setConfirming(false);
      setDeleting(false);
    }
  }

  const { course } = state;
  return (
    <div className="page-stack">
      <PageHeading
        backTo="/catalogue"
        backLabel="Course catalogue"
        eyebrow="Course catalogue"
        title={course ? `${course.code} ${course.name}` : 'Course details'}
        actions={course && canEdit && (
          <>
            <Link className="button button-secondary" to={`/catalogue/${course.id}/edit`}><Pencil size={16} aria-hidden="true" />Edit</Link>
            <button className="button button-danger" type="button" onClick={() => { setDeleteError(null); setConfirming(true); }} disabled={confirming || deleting}><Trash2 size={16} aria-hidden="true" />Delete</button>
          </>
        )}
      />
      {message.text && message.courseId === courseId && <div className="notice" role="status">{message.text}</div>}
      <ResourceState status={state.status} error={state.error} onRetry={loadCourse}>
        {course && (
          <>
            {confirming && (
              <div className="notice notice-warning course-confirm" role="alertdialog" aria-labelledby="delete-course-text">
                <p id="delete-course-text">Delete <strong>{course.code} {course.name}</strong> from the catalogue? This cannot be undone.</p>
                <div className="course-confirm-actions">
                  <button className="button button-secondary" type="button" onClick={() => setConfirming(false)} disabled={deleting}>Cancel</button>
                  <button className="button button-danger" type="button" onClick={confirmDelete} disabled={deleting}>{deleting ? 'Deleting...' : 'Delete course'}</button>
                </div>
              </div>
            )}
            {deleteError && (
              <div className="form-error" role="alert">
                <p>{deleteError.message}</p>
                {deleteError.blockers?.length > 0 && (
                  <ul className="course-blockers">
                    {deleteError.blockers.map((blocker) => (
                      <li key={`${blocker.source}-${blocker.id}`}>
                        {blocker.source === 'prerequisite'
                          ? <Link className="inline-link" to={`/catalogue/${blocker.id}`}>{blocker.label}</Link>
                          : blocker.label}{' '}
                        <span className="muted">({blocker.source})</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <section className="panel">
              <div className="panel-header"><h2>Course details</h2><Badge tone={COURSE_TYPE_TONES[course.type]}>{COURSE_TYPE_LABELS[course.type]}</Badge></div>
              <dl className="detail-grid">
                <Detail label="Code"><span className="course-code">{course.code}</span></Detail>
                <Detail label="Name">{course.name}</Detail>
                <Detail label="Course type">{COURSE_TYPE_LABELS[course.type]}</Detail>
                <Detail label="Credit hours">{course.creditHours}</Detail>
                <Detail label="Weekly hours (lecture / tutorial / lab)">{course.lectureHours} / {course.tutorialHours} / {course.labHours}</Detail>
                <Detail label="Major and recommended semester">{formatStudyPlan(course.studyPlan)}</Detail>
                <Detail label="Offering seasons">{course.offeringSeasons.join(', ')}</Detail>
              </dl>
            </section>
            <div className="course-relations">
              <section className="panel"><h2>Prerequisites</h2><p className="muted">Courses a student must pass before taking {course.code}.</p><CourseLinks courses={course.prerequisites} emptyText="No prerequisites." /></section>
              <section className="panel"><h2>Required by</h2><p className="muted">Courses that list {course.code} as a prerequisite.</p><CourseLinks courses={course.requiredBy} emptyText="No course requires it." /></section>
            </div>
          </>
        )}
      </ResourceState>
    </div>
  );
}

export default function CourseDetailPage() {
  return <ApiSession>{(user) => <CourseDetails canEdit={user.role === 'admin'} />}</ApiSession>;
}
