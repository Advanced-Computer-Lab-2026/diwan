import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Import, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge } from '../components/badge.jsx';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { deleteCourse, listCourses } from '../services/course-service.js';
import { COURSE_TYPE_LABELS, COURSE_TYPE_TONES, MAJORS, SEASONS, SEMESTERS, formatStudyPlan } from '../utils/course-format.js';
import '../styles/catalogue.css';

const SEARCH_DELAY_MS = 300;
const PAGE_SIZE = 20;
const EMPTY_FILTERS = { search: '', major: 'all', semester: 'all', type: 'all', season: 'all' };

const FILTER_OPTIONS = {
  major: [{ value: 'all', label: 'All majors' }, ...MAJORS.map((major) => ({ value: major, label: major }))],
  semester: [{ value: 'all', label: 'All semesters' }, ...SEMESTERS.map((semester) => ({ value: String(semester), label: `Semester ${semester}` }))],
  type: [{ value: 'all', label: 'All types' }, ...Object.entries(COURSE_TYPE_LABELS).map(([value, label]) => ({ value, label }))],
  season: [{ value: 'all', label: 'All seasons' }, ...SEASONS.map((season) => ({ value: season, label: season }))],
};

const buildColumns = (onDelete) => [
  { key: 'code', label: 'Code', render: (course) => <Link className="course-code inline-link" to={`/catalogue/${course.id}`}>{course.code}</Link> },
  { key: 'name', label: 'Name', render: (course) => <span className="course-name">{course.name}</span> },
  { key: 'creditHours', label: 'Credit hours' },
  { key: 'type', label: 'Type', render: (course) => <Badge tone={COURSE_TYPE_TONES[course.type]}>{COURSE_TYPE_LABELS[course.type]}</Badge> },
  { key: 'studyPlan', label: 'Major and semester', render: (course) => formatStudyPlan(course.studyPlan) },
  { key: 'offeringSeasons', label: 'Offered in', render: (course) => course.offeringSeasons.join(', ') },
  {
    key: 'prerequisites',
    label: 'Prerequisites',
    render: (course) => (course.prerequisites.length > 0
      ? <span className="course-code-list">{course.prerequisites.map((item) => item.code).join(', ')}</span>
      : <span className="muted">None</span>),
  },
  {
    key: 'actions',
    label: <span className="sr-only">Actions</span>,
    render: (course) => (
      <span className="course-row-actions">
        <Link className="button button-quiet" to={`/catalogue/${course.id}/edit`} aria-label={`Edit ${course.code}`}>
          <Pencil size={15} aria-hidden="true" />Edit
        </Link>
        <button className="button button-quiet course-row-delete" type="button" onClick={() => onDelete(course)} aria-label={`Delete ${course.code}`}>
          <Trash2 size={15} aria-hidden="true" />Delete
        </button>
      </span>
    ),
  },
];

// Sprint 1 feedback: delete straight from the catalogue row. Courses in use are refused by the server.
function DeleteCourseDialog({ course, onDeleted, onCancel }) {
  const [blockers, setBlockers] = useState([]);

  async function confirmDelete() {
    setBlockers([]);
    try {
      const { data } = await deleteCourse(course.id);
      onDeleted(data);
    } catch (error) {
      if (error.code === 'COURSE_IN_USE') setBlockers(error.details ?? []);
      throw error;
    }
  }

  return (
    <ConfirmationDialog open title="Delete this catalogue course?" confirmLabel="Delete course" tone="danger" onConfirm={confirmDelete} onCancel={onCancel}>
      <p>Permanently delete <strong><span className="course-code">{course.code}</span> {course.name}</strong> from the catalogue? This cannot be undone. Courses in use cannot be deleted.</p>
      {blockers.length > 0 && (
        <ul className="course-blockers">
          {blockers.map((blocker) => <li key={`${blocker.source}-${blocker.id}`}>{blocker.label} <span className="muted">({blocker.source})</span></li>)}
        </ul>
      )}
    </ConfirmationDialog>
  );
}

export default function CoursesPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ status: 'loading', courses: [], total: 0, error: null });
  const [message, setMessage] = useState(location.state?.message);
  const [deleting, setDeleting] = useState(null);

  useEffect(() => {
    if (location.state?.message) navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  const loadCourses = useCallback(async () => {
    setState((current) => ({ ...current, status: 'loading' }));
    try {
      const { data, total } = await listCourses({ ...filters, page, limit: PAGE_SIZE });
      setState({ status: 'ready', courses: data, total, error: null });
    } catch (error) {
      setState({ status: 'error', courses: [], total: 0, error });
    }
  }, [filters, page]);

  useEffect(() => {
    const timer = setTimeout(loadCourses, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [loadCourses]);

  function changeFilters(changes) {
    setFilters((current) => ({ ...current, ...changes }));
    setPage(1);
  }

  const pageCount = Math.max(1, Math.ceil(state.total / PAGE_SIZE));
  const columns = buildColumns((course) => { setMessage(''); setDeleting(course); });

  function handleDeleted(course) {
    setDeleting(null);
    setMessage(`${course.code} ${course.name} was deleted from the catalogue.`);
    loadCourses();
  }

  return (
    <div className="page-stack">
      <PageHeading
        eyebrow="Administration"
        title="Course catalogue"
        description="All courses for the CS and DMET majors. Each course is offered in Winter or Spring, and can also be offered in Summer."
        actions={(
          <>
            <Link className="button button-secondary" to="/catalogue/import"><Import size={16} aria-hidden="true" />Import CSV</Link>
            <Link className="button button-primary" to="/catalogue/new"><Plus size={16} aria-hidden="true" />New course</Link>
          </>
        )}
      />
      {message && <div className="notice" role="status">{message}</div>}
      <section className="panel" aria-label="Course catalogue">
        <FilterBar
          search={filters.search}
          onSearch={(search) => changeFilters({ search })}
          searchLabel="Search courses"
          placeholder="Code or name, e.g. CSEN 301"
          filters={Object.entries(FILTER_OPTIONS).map(([key, options]) => ({
            key, label: key[0].toUpperCase() + key.slice(1), value: filters[key], defaultValue: 'all', options,
            group: key === 'type' || key === 'season' ? 'Course details' : undefined,
          }))}
          onFilterChange={(key, value) => changeFilters({ [key]: value })}
          onClear={() => changeFilters(EMPTY_FILTERS)}
        />
        <ResourceState status={state.status} error={state.error} onRetry={loadCourses}>
          <DataTable columns={columns} rows={state.courses} rowTo={(course) => `/catalogue/${course.id}`} caption="Course catalogue" emptyTitle="No courses match these filters" emptyDescription="Try a different search or clear the filters." />
          {state.total > 0 && (
            <nav className="course-pagination" aria-label="Catalogue pages">
              <p className="muted">Showing {(page - 1) * PAGE_SIZE + 1}-{Math.min(page * PAGE_SIZE, state.total)} of {state.total}</p>
              <div className="course-pagination-buttons">
                <button className="button button-secondary" type="button" onClick={() => setPage((current) => current - 1)} disabled={page <= 1}><ChevronLeft size={15} aria-hidden="true" />Previous page</button>
                <span className="muted">Page {page} of {pageCount}</span>
                <button className="button button-secondary" type="button" onClick={() => setPage((current) => current + 1)} disabled={page >= pageCount}>Next page<ChevronRight size={15} aria-hidden="true" /></button>
              </div>
            </nav>
          )}
        </ResourceState>
      </section>
      {deleting && <DeleteCourseDialog key={deleting.id} course={deleting} onDeleted={handleDeleted} onCancel={() => setDeleting(null)} />}
    </div>
  );
}
