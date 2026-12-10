import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useResource } from '../hooks/use-resource.js';
import { createOfficeHour, deleteOfficeHour, listOfficeHours } from '../services/office-hour-service.js';
import { formatTimeSlot } from '../utils/format.js';
import '../styles/office-hours.css';

const TABS = [{ id: 'upcoming', label: 'Upcoming' }, { id: 'past', label: 'Past' }];
const EMPTY_FORM = { date: '', startTime: '', endTime: '', location: '' };

// /office-hours (Sprint 3): the advisor publishes free slots and sees who booked them
export default function OfficeHoursPage() {
  const [params, setParams] = useSearchParams();
  const filters = { when: params.get('when') === 'past' ? 'past' : 'upcoming', page: params.get('page') ?? '1' };
  const { data, status, error, retry } = useResource(listOfficeHours, [filters]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [message, setMessage] = useState(null);

  function change(updates) {
    const next = { ...filters, page: '1', ...updates };
    setParams(Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== '' && !(key === 'when' && value === 'upcoming'))), { replace: true });
  }

  function update(field, value) {
    setFormError(null);
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage(null);
    if (Object.values(form).some((value) => !value.trim())) {
      setFormError('Fill in the date, start time, end time and location.');
      return;
    }
    setSaving(true);
    try {
      await createOfficeHour(null, { ...form, location: form.location.trim() });
      setForm((current) => ({ ...EMPTY_FORM, location: current.location.trim() }));
      setMessage('The office hour was added. Your advising students can book it up to 12 hours before it starts.');
      retry();
    } catch (cause) {
      setFormError(cause.message);
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    await deleteOfficeHour(null, deleting.id);
    setDeleting(null);
    setMessage('The office hour was deleted.');
    retry();
  }

  const columns = [
    { key: 'when', label: 'When', render: (row) => <time dateTime={row.startsAt}>{formatTimeSlot(row.startsAt, row.endsAt)}</time> },
    { key: 'location', label: 'Location', render: (row) => row.location },
    { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
    {
      key: 'bookedBy',
      label: 'Booked by',
      render: (row) => (row.bookedBy ? <><strong>{row.bookedBy.fullName}</strong><div className="muted">{row.bookedBy.studentId}</div></> : 'Not booked'),
    },
    {
      key: 'actions',
      label: <span className="sr-only">Actions</span>,
      render: (row) => !row.bookedBy && (
        <button type="button" className="button button-quiet" onClick={() => { setMessage(null); setDeleting(row); }} aria-label={`Delete the office hour on ${formatTimeSlot(row.startsAt, row.endsAt)}`}>
          <Trash2 size={15} aria-hidden="true" />Delete
        </button>
      ),
    },
  ];
  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section className="page-stack" aria-label="Office hours">
      <PageHeading
        eyebrow="Advising system"
        title="Office hours"
        description="Publish free slots for your advising students. They book at least 12 hours before a slot starts, and you are notified when one is taken."
        backTo="/"
        backLabel="Back to overview"
      />
      {message && <div className="notice" role="status">{message}</div>}
      <form className="panel" onSubmit={handleSubmit} noValidate>
        <h2>Add an office hour</h2>
        {formError && <div className="form-error" role="alert">{formError}</div>}
        <div className="office-hours-form-grid">
          <div className="office-hours-field">
            <label htmlFor="office-hour-date">Date</label>
            <input id="office-hour-date" type="date" value={form.date} onChange={(event) => update('date', event.target.value)} />
          </div>
          <div className="office-hours-field">
            <label htmlFor="office-hour-start">Start time</label>
            <input id="office-hour-start" type="time" value={form.startTime} onChange={(event) => update('startTime', event.target.value)} />
          </div>
          <div className="office-hours-field">
            <label htmlFor="office-hour-end">End time</label>
            <input id="office-hour-end" type="time" value={form.endTime} onChange={(event) => update('endTime', event.target.value)} />
          </div>
          <div className="office-hours-field">
            <label htmlFor="office-hour-location">Location</label>
            <input id="office-hour-location" type="text" maxLength={200} placeholder="e.g. C7.201 or Online" value={form.location} onChange={(event) => update('location', event.target.value)} />
          </div>
        </div>
        <p className="muted">Times are in Cairo time. A slot is 10 minutes to 3 hours long and cannot overlap your other slots.</p>
        <div className="office-hours-actions">
          <button type="submit" className="button button-primary" disabled={saving}><Plus size={16} aria-hidden="true" />{saving ? 'Adding...' : 'Add office hour'}</button>
        </div>
      </form>
      <section className="panel">
        <div className="tabs" role="tablist" aria-label="Office hours">
          {TABS.map(({ id, label }) => (
            <button key={id} type="button" role="tab" aria-selected={filters.when === id} className="tab-button" onClick={() => change({ when: id })}>{label}</button>
          ))}
        </div>
        <ResourceState status={status} error={error} onRetry={retry}>
          {data && (
            <>
              <div className="data-table-summary">
                <p className="muted" role="status">{data.total} {data.total === 1 ? 'office hour' : 'office hours'}</p>
                <nav className="pagination" aria-label="Office hour pages">
                  <button type="button" className="button button-secondary" disabled={data.page <= 1} onClick={() => change({ page: String(data.page - 1) })}>Previous page</button>
                  <span>Page {data.page} of {pageCount}</span>
                  <button type="button" className="button button-secondary" disabled={data.page >= pageCount} onClick={() => change({ page: String(data.page + 1) })}>Next page</button>
                </nav>
              </div>
              <DataTable
                caption={filters.when === 'past' ? 'Past office hours' : 'Upcoming office hours'}
                columns={columns}
                rows={data.items}
                emptyTitle={filters.when === 'past' ? 'No past office hours yet' : 'No upcoming office hours yet'}
                emptyDescription={filters.when === 'past' ? 'Office hours move here once they end.' : 'Add a slot above and your advising students can book it.'}
              />
            </>
          )}
        </ResourceState>
      </section>
      {deleting && (
        <ConfirmationDialog
          open
          title="Delete this office hour?"
          confirmLabel="Delete office hour"
          tone="danger"
          onCancel={() => setDeleting(null)}
          onConfirm={confirmDelete}
        >
          <p>The slot on {formatTimeSlot(deleting.startsAt, deleting.endsAt)} will be removed and students can no longer book it. This cannot be undone.</p>
        </ConfirmationDialog>
      )}
    </section>
  );
}
