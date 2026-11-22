import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { canViewStudentDetails } from '../services/access.js';
import { advisorLabel, cairoTimestamp, getStudents, STUDENT_FILTERS, studentQuery, withResultsUrl } from '../services/student-service.js';
import '../styles/student-directory.css';

export default function StudentDirectoryPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const query = studentQuery(params);
  const { data, status, error, retry } = useResource(getStudents, [query.toString()]);
  const returnTo = `/students?${query}`;
  const generalDetails = canViewStudentDetails(user);
  const title = user.role === 'advisor' ? 'Advising students' : 'Students';
  const filters = Object.entries(STUDENT_FILTERS).map(([key, label]) => ({
    key, label: key === 'workflowStatus' && user.role === 'advisor' ? 'Schedule status' : label,
    value: query.get(key) ?? '', options: data?.filterOptions[key] ?? [
      { value: '', label: `All ${label.toLowerCase()}` },
      ...(query.get(key) ? [{ value: query.get(key), label: query.get(key) }] : []),
    ],
  }));
  useEffect(() => {
    if (data && String(data.page) !== params.get('page')) {
      const next = studentQuery(params);
      next.set('page', String(data.page));
      setParams(next, { replace: true });
    }
  }, [data, params, setParams]);
  const columns = [
    { key: 'fullName', label: 'Student', render: (student) => <div>
      <Link className="inline-link" to={withResultsUrl(`/${generalDetails ? 'students' : 'academic-history'}/${encodeURIComponent(student.studentId)}`, returnTo)}>{student.fullName}</Link>
      <div className="muted">{student.email}</div>
    </div> },
    { key: 'studentId', label: 'Student ID' },
    { key: 'studentType', label: 'Type' },
    { key: 'major', label: 'Major', render: (student) => student.major ?? 'Undeclared' },
    { key: 'currentSemester', label: 'Semester', render: (student) => student.currentSemester ?? 'Not available' },
    { key: 'advisor', label: 'Assigned advisor', render: advisorLabel },
    { key: 'academicStanding', label: 'Standing', render: (student) => student.academicStanding ?? 'Not available' },
    { key: 'accountStatus', label: 'Account', render: (student) => <Badge>{student.accountStatus}</Badge> },
    { key: 'workflowStatus', label: 'Workflow status', render: (student) => student.workflowStatus ?? 'Not available' },
    { key: 'blockingStep', label: 'Blocking step', render: (student) => student.blockingStep ?? 'Not available' },
    { key: 'lastUpdated', label: 'Last updated', render: (student) => student.lastUpdated ? <time dateTime={student.lastUpdated}>{cairoTimestamp(student.lastUpdated)}</time> : 'Not available' },
  ];
  if (user.role === 'coordinator') columns.push({ key: 'academic', label: 'Academic record', render: (student) => student.studentType === 'Advising'
    ? <Link className="inline-link" to={withResultsUrl(`/academic-history/${encodeURIComponent(student.studentId)}`, returnTo)}>Academic history</Link> : 'Not applicable' });

  function change(key, value) {
    const next = studentQuery(params);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== 'page') next.set('page', '1');
    setParams(next, { replace: key === 'q' });
  }

  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return (
    <section className="page-stack" aria-label="Student directory">
      <PageHeading eyebrow="Workspace" title={title} description="Search student ID, name or email and combine filters to find a student." backTo="/" backLabel="Back to overview" />
      <p className="muted">{user.role === 'advisor' ? 'All advising students are included, not only those assigned to you.' : 'Normal and advising students, including inactive accounts, are included.'} Workflow information is read-only. Timestamps use Africa/Cairo.</p>
      <p className="notice notice-warning" role="note" aria-label="Workflow coverage">Workflow reflects available schedule records only. Swap, request, approval, payment and reopening status data is not yet connected.</p>
      <section className="panel student-directory-results" aria-label="Student search and results">
        <FilterBar search={query.get('q') ?? ''} onSearch={(value) => change('q', value)} searchLabel="Search students" placeholder="Name, student ID or GUC email" filters={filters} onFilterChange={change} onClear={[...query.keys()].some((key) => key !== 'page') ? () => setParams({ page: '1' }) : undefined} />
        <ResourceState status={status} error={error} onRetry={retry}>
          {data && <>
            <p className="muted" role="status">Showing {data.students.length} of {data.total} students. Sorted by full name, then student ID.</p>
            <p className="muted">Source term: {data.term ? `${data.term.season} ${data.term.academicYear}` : 'Not available'}</p>
            {!data.term && <p className="notice notice-warning" role="note" aria-label="Source term unavailable">No source term is available. Workflow status and blocking step are not available.</p>}
            <DataTable columns={columns} rows={data.students} caption="Students and workflow from available schedule records" emptyTitle="No students match these filters" emptyDescription="Try a different search or clear the filters." />
            <nav className="pagination" aria-label="Student result pages">
              <button type="button" className="button button-secondary" disabled={data.page <= 1} onClick={() => change('page', String(data.page - 1))}>Previous page</button>
              <span>Page {data.page} of {pageCount}</span>
              <button type="button" className="button button-secondary" disabled={data.page >= pageCount} onClick={() => change('page', String(data.page + 1))}>Next page</button>
            </nav>
          </>}
        </ResourceState>
      </section>
    </section>
  );
}
