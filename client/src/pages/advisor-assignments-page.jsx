import { useCallback, useEffect, useState } from 'react';
import { UserCheck, X } from 'lucide-react';
import { Badge } from '../components/badge.jsx';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { assignAdvisor, getAssignmentHistory, listAdvisors, listAssignments } from '../services/advisor-service.js';
import '../styles/advisors.css';

const SEARCH_DELAY_MS = 300;
const STATUS_OPTIONS = [
  { value: 'all', label: 'All advising students' },
  { value: 'assigned', label: 'Assigned' },
  { value: 'unassigned', label: 'Unassigned' },
];

const formatDate = (value) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

// Req 14: assign or reassign one student, and show every advisor they have had.
function AssignmentPanel({ student, onAssigned, onClose }) {
  const [advisors, setAdvisors] = useState([]);
  const [history, setHistory] = useState({ status: 'loading', entries: [], error: null });
  const [advisorEmail, setAdvisorEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadHistory = useCallback(async () => {
    setHistory((current) => ({ ...current, status: 'loading' }));
    try {
      const { data } = await getAssignmentHistory(student.studentId);
      setHistory({ status: 'ready', entries: data, error: null });
    } catch (loadError) {
      setHistory({ status: 'error', entries: [], error: loadError });
    }
  }, [student.studentId]);

  useEffect(() => {
    listAdvisors()
      .then(({ data }) => setAdvisors(data.filter((advisor) => advisor.isActive)))
      .catch((loadError) => setError(loadError.message));
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const availableAdvisors = advisors.filter((advisor) => advisor.id !== student.advisor?.id);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!advisorEmail) return;
    setSaving(true);
    setError('');
    try {
      const { data } = await assignAdvisor(student.studentId, advisorEmail);
      setAdvisorEmail('');
      onAssigned(data);
      loadHistory();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel assignment-panel" aria-labelledby="assignment-panel-heading">
      <div className="panel-header">
        <div>
          <h2 id="assignment-panel-heading">{student.advisor ? 'Reassign advisor' : 'Assign advisor'}</h2>
          <p className="muted">
            {student.fullName} ({student.studentId}). Current advisor: {student.advisor?.fullName ?? 'none'}.
            The student's schedule, requests and plans stay as they are.
          </p>
        </div>
        <button className="button button-quiet" type="button" onClick={onClose} aria-label="Close assignment panel">
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <form className="advisor-form-row" onSubmit={handleSubmit}>
        <div className="advisor-form-field">
          <label htmlFor="assign-advisor">New advisor</label>
          <select id="assign-advisor" value={advisorEmail} onChange={(event) => setAdvisorEmail(event.target.value)}>
            <option value="">Choose an advisor</option>
            {availableAdvisors.map((advisor) => (
              <option key={advisor.id} value={advisor.email}>
                {advisor.fullName} ({advisor.assignedStudentCount} students)
              </option>
            ))}
          </select>
        </div>
        <button className="button button-primary" type="submit" disabled={!advisorEmail || saving}>
          <UserCheck size={16} aria-hidden="true" />
          {saving ? 'Saving...' : student.advisor ? 'Reassign' : 'Assign'}
        </button>
      </form>
      {error && <p className="form-error advisor-message-top">{error}</p>}

      <h3 className="assignment-history-heading">Advisor history</h3>
      <ResourceState
        status={history.status}
        error={history.error}
        onRetry={loadHistory}
        empty={history.entries.length === 0}
        emptyTitle="No advisor history"
        emptyDescription="This student has not had an advisor yet."
      >
        <ol className="assignment-history">
          {history.entries.map((entry) => (
            <li key={entry.id}>
              <strong>{entry.advisor.fullName}</strong> <span className="muted">{entry.advisor.email}</span>
              <div className="muted">
                {formatDate(entry.assignedAt)} to {entry.endedAt ? formatDate(entry.endedAt) : 'now'}
                {entry.assignedBy && ` · assigned by ${entry.assignedBy.fullName}`}
              </div>
              {!entry.endedAt && <Badge tone="success">Current</Badge>}
            </li>
          ))}
        </ol>
      </ResourceState>
    </section>
  );
}

export function AdvisorAssignmentsPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [state, setState] = useState({ status: 'loading', students: [], error: null });
  const [selected, setSelected] = useState(null);
  const [message, setMessage] = useState('');

  const loadStudents = useCallback(async () => {
    setState((current) => ({ ...current, status: 'loading' }));
    try {
      const { data } = await listAssignments({ search, status });
      setState({ status: 'ready', students: data, error: null });
    } catch (error) {
      setState({ status: 'error', students: [], error });
    }
  }, [search, status]);

  useEffect(() => {
    const timer = setTimeout(loadStudents, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [loadStudents]);

  function handleAssigned(student) {
    const change = student.previousAdvisor
      ? `reassigned from ${student.previousAdvisor.fullName} to ${student.advisor.fullName}`
      : `assigned to ${student.advisor.fullName}`;
    setMessage(`${student.fullName} was ${change}.`);
    setSelected(student);
    loadStudents();
  }

  const columns = [
    {
      key: 'fullName',
      label: 'Student',
      render: (student) => (
        <>
          <strong>{student.fullName}</strong>
          <div className="muted">{student.studentId} · {student.email}</div>
        </>
      ),
    },
    { key: 'major', label: 'Major', render: (student) => `${student.major} · Semester ${student.currentSemester}` },
    {
      key: 'advisor',
      label: 'Current advisor',
      render: (student) =>
        student.advisor ? (
          <>
            {student.advisor.fullName}
            <div className="muted">{student.advisor.email}</div>
          </>
        ) : (
          <Badge tone="warning">Unassigned</Badge>
        ),
    },
    {
      key: 'actions',
      label: <span className="sr-only">Actions</span>,
      render: (student) => (
        <button
          className="button button-secondary"
          type="button"
          onClick={() => {
            setMessage('');
            setSelected(student);
          }}
          aria-label={`${student.advisor ? 'Reassign' : 'Assign'} advisor for ${student.fullName}`}
        >
          {student.advisor ? 'Reassign' : 'Assign'}
        </button>
      ),
    },
  ];

  return (
    <div className="page-stack">
      <PageHeading
        eyebrow="Advising system"
        title="Advisor assignments"
        description="Assign or reassign an advisor to an advising student. Reassigning keeps the student's schedule, requests, plans and advisor history."
      />

      {message && <div className="notice" role="status">{message}</div>}

      {selected && (
        <AssignmentPanel
          key={selected.studentId}
          student={selected}
          onAssigned={handleAssigned}
          onClose={() => setSelected(null)}
        />
      )}

      <section className="panel" aria-label="Advising students">
        <FilterBar
          search={search}
          onSearch={setSearch}
          searchLabel="Search advising students"
          placeholder="Student ID, name or GUC email"
          filters={[{ key: 'status', label: 'Advisor', value: status, options: STATUS_OPTIONS }]}
          onFilterChange={(_key, value) => setStatus(value)}
          onClear={() => {
            setSearch('');
            setStatus('all');
          }}
        />
        <ResourceState status={state.status} error={state.error} onRetry={loadStudents}>
          <DataTable
            columns={columns}
            rows={state.students}
            caption="Advising students and their advisors"
            emptyTitle="No advising students found"
            emptyDescription="Try a different search or clear the filters."
          />
        </ResourceState>
      </section>
    </div>
  );
}
