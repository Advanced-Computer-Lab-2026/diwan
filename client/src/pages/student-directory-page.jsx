import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getAdvisingStudents } from '../services/academic-service.js';

export default function StudentDirectoryPage() {
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(getAdvisingStudents);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ major: '', advisor: '', status: '' });
  const students = data ?? [];
  const query = search.trim().toLowerCase();
  const hasFilters = Boolean(search || filters.major || filters.advisor || filters.status);
  const advisors = [...new Map(
    students.filter((student) => student.advisor).map((student) => [student.advisor.id, student.advisor]),
  ).values()].sort((first, second) => first.fullName.localeCompare(second.fullName));
  const visibleStudents = students.filter((student) => (
    (!query || [student.fullName, student.studentId, student.email].some((value) => value.toLowerCase().includes(query)))
    && (!filters.major || student.major === filters.major)
    && (!filters.advisor || (student.advisor?.id ?? 'unassigned') === filters.advisor)
    && (!filters.status || student.scheduleStatus === filters.status)
  ));
  const filterOptions = [
    {
      key: 'major', label: 'Major', value: filters.major,
      options: [
        { value: '', label: 'All majors' },
        ...[...new Set(students.map((student) => student.major))].sort().map((major) => ({ value: major, label: major })),
      ],
    },
    {
      key: 'advisor', label: 'Assigned advisor', value: filters.advisor,
      options: [
        { value: '', label: 'All advisors' },
        ...advisors.map((advisor) => ({
          value: advisor.id,
          label: `${advisor.fullName}${advisor.id === user?.id ? ' (my assigned students)' : ''}`,
        })),
        { value: 'unassigned', label: 'Unassigned' },
      ],
    },
    {
      key: 'status', label: 'Schedule status', value: filters.status,
      options: [
        { value: '', label: 'All statuses' },
        ...[...new Set(students.map((student) => student.scheduleStatus))].sort().map((value) => ({ value, label: value })),
      ],
    },
  ];
  const columns = [
    {
      key: 'fullName', label: 'Student',
      render: (student) => (
        <div>
          <Link className="inline-link" to={`/academic-history/${encodeURIComponent(student.studentId)}`}>
            {student.fullName}
          </Link>
          <div className="muted">{student.email}</div>
        </div>
      ),
    },
    { key: 'studentId', label: 'Student ID' },
    { key: 'major', label: 'Major' },
    { key: 'currentSemester', label: 'Semester' },
    { key: 'advisor', label: 'Assigned advisor', render: (student) => student.advisor?.fullName ?? 'Unassigned' },
    { key: 'scheduleStatus', label: 'Schedule status', render: (student) => <Badge tone="info">{student.scheduleStatus}</Badge> },
    { key: 'blockingStep', label: 'Blocking step', render: (student) => student.blockingStep || 'None' },
    {
      key: 'lastUpdated', label: 'Last updated',
      render: (student) => (
        <time dateTime={student.lastUpdated}>
          {new Date(student.lastUpdated).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
        </time>
      ),
    },
  ];

  function clearFilters() {
    setSearch('');
    setFilters({ major: '', advisor: '', status: '' });
  }

  return (
    <section className="page-stack" aria-label="Advising student directory">
      <PageHeading
        eyebrow="Advising workspace"
        title="Advising students"
        description="Find an advising student and open their academic record."
        backTo="/"
        backLabel="Back to overview"
      />
      <p className="muted">All advising students are included, not only those assigned to you. Workflow information is read-only.</p>
      <ResourceState
        status={status}
        error={error}
        onRetry={retry}
        empty={status === 'success' && students.length === 0}
        emptyTitle="No advising students"
        emptyDescription="No advising student records are available."
      >
        <section className="panel" aria-label="Student search and results">
          <FilterBar
            search={search}
            onSearch={setSearch}
            searchLabel="Search advising students"
            placeholder="Name, student ID or GUC email"
            filters={filterOptions}
            onFilterChange={(key, value) => setFilters((current) => ({ ...current, [key]: value }))}
            onClear={hasFilters ? clearFilters : undefined}
          />
          <p className="muted" role="status">Showing {visibleStudents.length} of {students.length} advising students</p>
          <DataTable
            columns={columns}
            rows={visibleStudents}
            rowKey="id"
            caption="Advising students and their system-calculated scheduling workflow"
            emptyTitle="No matching students"
            emptyDescription="Try a different name, student ID or email, or clear the combined filters."
          />
        </section>
      </ResourceState>
    </section>
  );
}
