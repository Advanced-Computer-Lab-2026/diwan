import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { canViewStudentDetails } from '../services/access.js';
import { advisorLabel, cairoTimestamp, getStudents, STUDENT_FILTERS, studentQuery, withResultsUrl } from '../services/student-service.js';
import '../styles/student-directory.css';

const FILTER_GROUPS = {
  major: 'Academic',
  currentSemester: 'Academic',
  academicStanding: 'Academic',
  workflowStatus: 'Advising and scheduling',
  blockingStep: 'Advising and scheduling',
  advisingReason: 'Advising and scheduling',
  pendingRequestType: 'Advising and scheduling',
  accountStatus: 'Account',
};

export default function StudentDirectoryPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams({ page: '1' });
  const query = studentQuery(params);
  const { data, status, error, retry } = useResource(getStudents, [query.toString()]);
  const returnTo = `/students?${query}`;
  const generalDetails = canViewStudentDetails(user);
  const title = user.role === 'advisor' ? 'Advising students' : 'Students';
  const filters = Object.entries(STUDENT_FILTERS).map(([key, label]) => ({
    key, label: key === 'workflowStatus' && user.role === 'advisor' ? 'Schedule status' : label,
    group: FILTER_GROUPS[key],
    value: query.get(key) ?? '', options: data?.filterOptions[key] ?? [
      { value: '', label: `All ${label.toLowerCase()}` },
      ...(query.get(key) ? [{ value: query.get(key), label: query.get(key) }] : []),
    ],
  }));
  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  useEffect(() => {
    if (!data) return;
    const page = String(Math.min(data.page, pageCount));
    if (page !== params.get('page')) {
      const next = studentQuery(params);
      next.set('page', page);
      setParams(next, { replace: true });
    }
  }, [data, pageCount, params, setParams]);
  const columns = [
    { key: 'fullName', label: 'Student', render: (student) => <>
      <div className="student-directory-identity">
        <Link className="inline-link student-directory-row-link" to={withResultsUrl(`/${generalDetails ? 'students' : 'academic-history'}/${encodeURIComponent(student.studentId)}`, returnTo)}>{student.fullName}</Link>
        <Badge>{student.studentType}</Badge>
        <StatusBadge status={student.accountStatus} />
      </div>
      <div className="student-directory-secondary">{student.studentId} <span>{student.email}</span></div>
    </> },
    { key: 'academics', label: 'Academics', render: (student) => <>
      <span>{student.major ?? 'Undeclared'}</span>
      <div className="student-directory-secondary">Semester {student.currentSemester ?? 'not available'}</div>
      <div className="student-directory-secondary">Standing <span>{student.academicStanding ?? 'Not available'}</span></div>
    </> },
    { key: 'advisor', label: 'Assigned advisor', render: advisorLabel },
    { key: 'workflowStatus', label: 'Workflow', render: (student) => <>
      <StatusBadge status={student.workflowStatus} />
      <div className="student-directory-secondary">Blocking step <span>{student.blockingStep ?? 'Not available'}</span></div>
      {user.role !== 'administrator' && <div className="student-directory-secondary">Updated {student.lastUpdated ? <time dateTime={student.lastUpdated}>{cairoTimestamp(student.lastUpdated)}</time> : 'not available'}</div>}
    </> },
  ];
  if (user.role === 'coordinator') columns.push({ key: 'academic', label: 'Academic record', render: (student) => student.studentType === 'Advising'
    ? <Link className="inline-link student-directory-academic-link" to={withResultsUrl(`/academic-history/${encodeURIComponent(student.studentId)}`, returnTo)}>Academic history</Link> : 'Not applicable' });

  function change(key, value) {
    const next = studentQuery(params);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== 'page') next.set('page', '1');
    setParams(next, { replace: key === 'q' });
  }

  return (
    <section className="page-stack" aria-label="Student directory">
      <PageHeading eyebrow="Workspace" title={title} description="Search student ID, name or email and combine filters to find a student." backTo="/" backLabel="Back to overview" />
      <section className="panel student-directory-results" aria-label="Student search and results">
        <FilterBar search={query.get('q') ?? ''} onSearch={(value) => change('q', value)} searchLabel="Search students" placeholder="Name, student ID or GUC email" filters={filters} onFilterChange={change} onClear={[...query.keys()].some((key) => key !== 'page') ? () => setParams({ page: '1' }) : undefined} />
        <ResourceState status={status} error={error} onRetry={retry}>
          {data && <>
            <div className="student-directory-result-summary">
              <p className="muted" role="status">Showing {data.students.length} of {data.total} students.</p>
              <p className="muted">Source term: {data.term ? `${data.term.season} ${data.term.academicYear}` : 'Not available'}</p>
              <nav className="pagination" aria-label="Student result pages">
                <button type="button" className="button button-secondary" disabled={data.page <= 1} onClick={() => change('page', String(data.page - 1))}>Previous page</button>
                <span>Page {data.page} of {pageCount}</span>
                <button type="button" className="button button-secondary" disabled={data.page >= pageCount} onClick={() => change('page', String(data.page + 1))}>Next page</button>
              </nav>
            </div>
            <details className="student-directory-about">
              <summary>About these results</summary>
              <p className="muted">{user.role === 'advisor' ? 'All advising students are included, not only those assigned to you.' : 'Normal and advising students, including inactive accounts, are included.'} Results are sorted by full name, then student ID. Workflow status is calculated from completed schedule, swap, request, approval and payment actions and cannot be edited. Timestamps use Africa/Cairo.</p>
            </details>
            {!data.term && <p className="notice notice-warning" role="note" aria-label="Source term unavailable">No source term is available. Workflow status and blocking step are not available.</p>}
            <DataTable columns={columns} rows={data.students} rowClassName={() => 'student-directory-row'} caption="Students and their current scheduling workflow" emptyTitle="No students match these filters" emptyDescription="Try a different search or clear the filters." />
          </>}
        </ResourceState>
      </section>
    </section>
  );
}
