import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { list, listAdvisors } from '../services/advising-student-service.js';
import '../styles/advisors.css';

const SEARCH_DELAY_MS = 300;
const PAGE_LIMIT = 20;
const ALL_OPTION = (label) => ({ value: 'all', label });
const ADVISOR_OPTIONS = [ALL_OPTION('All advisors'), { value: 'me', label: 'My assigned students' }];
const MAJOR_OPTIONS = [ALL_OPTION('All majors'), { value: 'CSEN', label: 'CSEN' }, { value: 'DMET', label: 'DMET' }];
const REASON_OPTIONS = [
  ALL_OPTION('All reasons'),
  { value: 'probation', label: 'Probation' },
  { value: 'graduation_check', label: 'Graduation check' },
  { value: 'general', label: 'General advising' },
];
const STATUS_OPTIONS = [
  ALL_OPTION('All statuses'),
  { value: 'Not Started', label: 'Not started' },
  { value: 'Ready for Student Review', label: 'Ready for student review' },
  { value: 'Pending Approval', label: 'Pending approval' },
  { value: 'Processed', label: 'Processed' },
];
const REQUEST_OPTIONS = [
  ALL_OPTION('All request types'),
  { value: 'slot_change', label: 'Slot change' },
  { value: 'extra_hours', label: 'Extra hours' },
  { value: 'mandatory_course_removal', label: 'Mandatory-course removal' },
  { value: 'graduation_plan', label: 'Graduation plan' },
  { value: 'exit_exam', label: 'Exit exam' },
];

const formatDate = (value) => value
  ? new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  : '-';

const statusTone = (status) => status === 'Not Started' ? 'neutral' : 'info';

export function AdvisingStudentsPage() {
  const navigate = useNavigate();
  const [filters, setFilters] = useState({ q: '', advisor: 'all', major: 'all', advisingReason: 'all', status: 'all', requestType: 'all' });
  const [page, setPage] = useState(1);
  const [advisorState, setAdvisorState] = useState({ status: 'loading', advisors: [], error: null });
  const [state, setState] = useState({ status: 'loading', students: [], total: 0, error: null });

  const loadStudents = useCallback(async () => {
    setState((current) => ({ ...current, status: 'loading' }));
    try {
      const response = await list({ ...filters, page, limit: PAGE_LIMIT });
      setState({ status: 'ready', students: response.data, total: response.total, error: null });
    } catch (error) {
      setState({ status: 'error', students: [], total: 0, error });
    }
  }, [filters, page]);

  useEffect(() => {
    let cancelled = false;
    listAdvisors()
      .then(({ data }) => {
        if (!cancelled) setAdvisorState({ status: 'ready', advisors: data, error: null });
      })
      .catch((error) => {
        if (!cancelled) setAdvisorState({ status: 'error', advisors: [], error });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(loadStudents, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [loadStudents]);

  function changeFilter(key, value) {
    setPage(1);
    setFilters((current) => ({ ...current, [key]: value }));
  }

  const columns = [
    { key: 'fullName', label: 'Name', render: (student) => <strong>{student.fullName}</strong> },
    { key: 'studentId', label: 'Student ID' },
    { key: 'email', label: 'Email' },
    { key: 'major', label: 'Major' },
    { key: 'currentSemester', label: 'Semester', render: (student) => student.currentSemester },
    {
      key: 'assignedAdvisor',
      label: 'Assigned advisor',
      render: (student) => student.assignedAdvisor?.fullName || <Badge tone="warning">Unassigned</Badge>,
    },
    { key: 'workflowStatus', label: 'Status', render: (student) => <Badge tone={statusTone(student.workflowStatus)}>{student.workflowStatus}</Badge> },
    { key: 'blockingStep', label: 'Blocking step', render: (student) => student.blockingStep || '-' },
    { key: 'lastUpdate', label: 'Last update', render: (student) => <time dateTime={student.lastUpdate}>{formatDate(student.lastUpdate)}</time> },
  ];

  const totalPages = Math.max(1, Math.ceil(state.total / PAGE_LIMIT));
  const advisorOptions = [
    ...ADVISOR_OPTIONS,
    ...advisorState.advisors.map((advisor) => ({ value: advisor.id, label: advisor.fullName })),
  ];

  return (
    <div className="page-stack">
      <PageHeading
        eyebrow="Advising"
        title="Advising students"
        description="Search and filter all advising students, then open a student's academic and workflow details."
      />

      <section className="panel" aria-label="Advising students">
        <FilterBar
          search={filters.q}
          onSearch={(q) => changeFilter('q', q)}
          searchLabel="Search advising students"
          placeholder="Student ID, name or email"
          filters={[
            { key: 'advisor', label: 'Advisor', value: filters.advisor, options: advisorOptions },
            { key: 'major', label: 'Major', value: filters.major, options: MAJOR_OPTIONS },
            { key: 'advisingReason', label: 'Reason', value: filters.advisingReason, options: REASON_OPTIONS },
            { key: 'status', label: 'Status', value: filters.status, options: STATUS_OPTIONS },
            { key: 'requestType', label: 'Request type', value: filters.requestType, options: REQUEST_OPTIONS },
          ]}
          onFilterChange={changeFilter}
          onClear={() => {
            setPage(1);
            setFilters({ q: '', advisor: 'all', major: 'all', advisingReason: 'all', status: 'all', requestType: 'all' });
          }}
        />
        {advisorState.status === 'loading' && <p className="muted" role="status">Loading advisor filters...</p>}
        {advisorState.status === 'error' && <p className="form-error" role="alert">{advisorState.error.message || 'We could not load the advisor filter.'}</p>}
        <ResourceState status={state.status} error={state.error} onRetry={loadStudents}>
          <DataTable
            columns={columns}
            rows={state.students}
            caption="Advising students"
            rowKey="studentId"
            onRowClick={(student) => navigate(`/advising-students/${encodeURIComponent(student.studentId)}`)}
            emptyTitle="No advising students found"
            emptyDescription="Try a different search or clear the filters."
          />
          {state.total > 0 && (
            <div className="pagination" aria-label="Advising student pages">
              <span className="muted">Showing page {page} of {totalPages} ({state.total} students)</span>
              <div className="button-row">
                <button className="button button-secondary" type="button" onClick={() => setPage((current) => current - 1)} disabled={page === 1}>Previous</button>
                <button className="button button-secondary" type="button" onClick={() => setPage((current) => current + 1)} disabled={page >= totalPages}>Next</button>
              </div>
            </div>
          )}
        </ResourceState>
      </section>
    </div>
  );
}
