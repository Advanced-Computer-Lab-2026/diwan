import { useCallback, useEffect, useState } from 'react';
import { UserCheck, UserX } from 'lucide-react';
import { Badge } from '../components/badge.jsx';
import { DataTable } from '../components/data-table.jsx';
import { DatabaseSignIn } from '../components/database-sign-in.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { listUsers, updateAccountStatus } from '../services/user-account-service.js';
import '../styles/advisors.css';

const SEARCH_DELAY_MS = 300;
const ROLE_LABELS = { student: 'Student', advisor: 'Advisor', coordinator: 'Coordinator', admin: 'Administrator' };
const ROLE_OPTIONS = [{ value: 'all', label: 'All roles' }, ...Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }))];
const STATUS_OPTIONS = [
  { value: 'all', label: 'All accounts' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Deactivated' },
];

function roleLabel(user) {
  if (user.role !== 'student') return ROLE_LABELS[user.role];
  return user.studentType === 'Advising' ? 'Advising student' : 'Normal student';
}

// Req 10: the Administrator activates or deactivates any account. Nothing is deleted.
export default function UserAccountsPage() {
  const [filters, setFilters] = useState({ search: '', role: 'all', status: 'all' });
  const [state, setState] = useState({ status: 'loading', users: [], error: null });
  const [pendingDeactivation, setPendingDeactivation] = useState(null);
  const [savingId, setSavingId] = useState(null);
  const [message, setMessage] = useState(null);

  const loadUsers = useCallback(async () => {
    setState((current) => ({ ...current, status: 'loading' }));
    try {
      const { users } = await listUsers(filters);
      setState({ status: 'ready', users, error: null });
    } catch (error) {
      setState({ status: 'error', users: [], error });
    }
  }, [filters]);

  useEffect(() => {
    const timer = setTimeout(loadUsers, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [loadUsers]);

  async function changeStatus(user, isActive) {
    setSavingId(user.id);
    setMessage(null);
    try {
      await updateAccountStatus(user.id, isActive);
      setMessage({
        tone: 'success',
        text: isActive
          ? `${user.fullName}'s account was activated. They can log in again.`
          : `${user.fullName}'s account was deactivated and they can no longer log in. Their history is kept.`,
      });
      loadUsers();
    } catch (error) {
      setMessage({ tone: 'error', text: error.message });
    } finally {
      setSavingId(null);
      setPendingDeactivation(null);
    }
  }

  const columns = [
    {
      key: 'fullName',
      label: 'Name',
      render: (user) => (
        <>
          <strong>{user.fullName}</strong>
          {user.studentId && <div className="muted">{user.studentId}</div>}
        </>
      ),
    },
    { key: 'email', label: 'GUC email' },
    { key: 'role', label: 'Role', render: (user) => <Badge tone="neutral">{roleLabel(user)}</Badge> },
    {
      key: 'isActive',
      label: 'Status',
      render: (user) => <Badge tone={user.isActive ? 'info' : 'warning'}>{user.isActive ? 'Active' : 'Deactivated'}</Badge>,
    },
    {
      key: 'actions',
      label: <span className="sr-only">Actions</span>,
      render: (user) =>
        user.isActive ? (
          <button
            className="button button-quiet"
            type="button"
            disabled={savingId === user.id}
            onClick={() => {
              setMessage(null);
              setPendingDeactivation(user);
            }}
            aria-label={`Deactivate ${user.fullName}`}
          >
            <UserX size={15} aria-hidden="true" />
            Deactivate
          </button>
        ) : (
          <button
            className="button button-secondary"
            type="button"
            disabled={savingId === user.id}
            onClick={() => changeStatus(user, true)}
            aria-label={`Activate ${user.fullName}`}
          >
            <UserCheck size={15} aria-hidden="true" />
            {savingId === user.id ? 'Activating...' : 'Activate'}
          </button>
        ),
    },
  ];

  if (state.error?.status === 401) {
    return (
      <div className="page-stack">
        <PageHeading eyebrow="Administration" title="User accounts" />
        <DatabaseSignIn defaultEmail="mona.abdelrahman@guc.edu.eg" roleLabel="Administrator" onSignedIn={loadUsers} />
      </div>
    );
  }

  return (
    <div className="page-stack">
      <PageHeading
        eyebrow="Administration"
        title="User accounts"
        description="Activate or deactivate accounts. A deactivated user cannot log in, but their academic, scheduling and audit history is kept."
      />

      <section className="panel" aria-label="User accounts">
        <FilterBar
          search={filters.search}
          onSearch={(search) => setFilters((current) => ({ ...current, search }))}
          searchLabel="Search accounts"
          placeholder="Name, GUC email or student ID"
          filters={[
            { key: 'role', label: 'Role', value: filters.role, options: ROLE_OPTIONS },
            { key: 'status', label: 'Status', value: filters.status, options: STATUS_OPTIONS },
          ]}
          onFilterChange={(key, value) => setFilters((current) => ({ ...current, [key]: value }))}
          onClear={() => setFilters({ search: '', role: 'all', status: 'all' })}
        />

        {message && (
          <div className={message.tone === 'error' ? 'form-error advisor-message' : 'notice advisor-message'} role="status">
            {message.text}
          </div>
        )}

        {pendingDeactivation && (
          <div className="notice notice-warning advisor-confirm" role="alertdialog" aria-labelledby="deactivate-text">
            <p id="deactivate-text">
              Deactivate <strong>{pendingDeactivation.fullName}</strong> ({pendingDeactivation.email})? They will be logged
              out and unable to log in. Nothing is deleted.
            </p>
            <div className="advisor-confirm-actions">
              <button className="button button-secondary" type="button" onClick={() => setPendingDeactivation(null)} disabled={Boolean(savingId)}>
                Cancel
              </button>
              <button className="button button-danger" type="button" onClick={() => changeStatus(pendingDeactivation, false)} disabled={Boolean(savingId)}>
                {savingId ? 'Deactivating...' : 'Deactivate account'}
              </button>
            </div>
          </div>
        )}

        <ResourceState status={state.status} error={state.error} onRetry={loadUsers}>
          <DataTable
            columns={columns}
            rows={state.users}
            caption="User accounts"
            emptyTitle="No accounts found"
            emptyDescription="Try a different search or clear the filters."
          />
        </ResourceState>
      </section>
    </div>
  );
}
