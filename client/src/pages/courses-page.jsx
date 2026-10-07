import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Import, Pencil, Plus } from 'lucide-react';
import { Badge } from '../components/badge.jsx';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { ApiSession } from '../components/api-session.jsx';
import { listCourses } from '../services/course-service.js';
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

function columnsFor(canEdit) {
  const columns = [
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
  ];
  if (canEdit) {
    columns.push({
      key: 'actions',
      label: <span className="sr-only">Actions</span>,
      render: (course) => (
        <Link className="button button-quiet" to={`/catalogue/${course.id}/edit`} aria-label={`Edit ${course.code}`}>
          <Pencil size={15} aria-hidden="true" />Edit
        </Link>
      ),
    });
  }
  return columns;
}

function Catalogue({ canEdit }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ status: 'loading', courses: [], total: 0, error: null });
  const [message] = useState(location.state?.message);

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

  return (
    <div className="page-stack">
      <PageHeading
        eyebrow="Administration"
        title="Course catalogue"
        description="Courses already in the database, using the catalogue's CS and DMET majors. A course is offered in Winter or Spring, and may also be offered in Summer."
        actions={canEdit && (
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
          filters={Object.entries(FILTER_OPTIONS).map(([key, options]) => ({ key, label: key[0].toUpperCase() + key.slice(1), value: filters[key], options }))}
          onFilterChange={(key, value) => changeFilters({ [key]: value })}
          onClear={() => changeFilters(EMPTY_FILTERS)}
        />
        <ResourceState status={state.status} error={state.error} onRetry={loadCourses}>
          <DataTable columns={columnsFor(canEdit)} rows={state.courses} caption="Course catalogue" emptyTitle="No matching courses" emptyDescription="Try another search or clear the filters." />
          {state.total > 0 && (
            <nav className="course-pagination" aria-label="Catalogue pages">
              <p className="muted">Showing {(page - 1) * PAGE_SIZE + 1}-{Math.min(page * PAGE_SIZE, state.total)} of {state.total}</p>
              <div className="course-pagination-buttons">
                <button className="button button-secondary" type="button" onClick={() => setPage((current) => current - 1)} disabled={page <= 1}><ChevronLeft size={15} aria-hidden="true" />Previous</button>
                <span className="muted">Page {page} of {pageCount}</span>
                <button className="button button-secondary" type="button" onClick={() => setPage((current) => current + 1)} disabled={page >= pageCount}>Next<ChevronRight size={15} aria-hidden="true" /></button>
              </div>
            </nav>
          )}
        </ResourceState>
      </section>
    </div>
  );
}

export default function CoursesPage() {
  return <ApiSession>{(user) => <Catalogue canEdit={user.role === 'admin'} />}</ApiSession>;
}
