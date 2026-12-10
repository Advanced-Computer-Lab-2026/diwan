import { useState } from 'react';
import { CalendarCheck, Undo2 } from 'lucide-react';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useResource } from '../hooks/use-resource.js';
import { bookOfficeHour, cancelOfficeHourBooking, getMyOfficeHours } from '../services/office-hour-service.js';
import { formatDateTime, formatTimeSlot } from '../utils/format.js';
import '../styles/office-hours.css';

// /my-office-hours (Sprint 3): the advising student books one of their advisor's free slots
export default function MyOfficeHoursPage() {
  const { data, status, error, retry } = useResource(getMyOfficeHours, []);
  const [booking, setBooking] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [message, setMessage] = useState(null);

  async function confirmBook() {
    await bookOfficeHour(null, booking.id);
    setBooking(null);
    setMessage(`Your office hour on ${formatTimeSlot(booking.startsAt, booking.endsAt)} is booked. Your advisor has been notified.`);
    retry();
  }

  async function confirmCancel() {
    await cancelOfficeHourBooking(null, data.booking.id);
    setCancelling(false);
    setMessage('Your booking was cancelled. The slot is free again, and you can book another one.');
    retry();
  }

  const noticeHours = data?.noticeHours ?? 12;
  const columns = [
    { key: 'when', label: 'When', render: (row) => <time dateTime={row.startsAt}>{formatTimeSlot(row.startsAt, row.endsAt)}</time> },
    { key: 'location', label: 'Location', render: (row) => row.location },
    { key: 'closes', label: 'Book before', render: (row) => <time dateTime={row.bookingClosesAt}>{formatDateTime(row.bookingClosesAt)}</time> },
    {
      key: 'actions',
      label: <span className="sr-only">Actions</span>,
      render: (row) => (row.bookable ? (
        <button type="button" className="button button-quiet" onClick={() => { setMessage(null); setBooking(row); }} aria-label={`Book the office hour on ${formatTimeSlot(row.startsAt, row.endsAt)}`}>
          <CalendarCheck size={15} aria-hidden="true" />Book
        </button>
      ) : <span className="muted office-hours-reason">{row.unavailableReason}</span>),
    },
  ];
  const pastColumns = columns.slice(0, 2);

  return (
    <section className="page-stack" aria-label="Office hours">
      <PageHeading
        eyebrow="Advising system"
        title="Office hours"
        description={`Book a free slot with your advisor. Book or cancel at least ${noticeHours} hours before it starts, one upcoming slot at a time.`}
        backTo="/"
        backLabel="Back to overview"
      />
      {message && <div className="notice" role="status">{message}</div>}
      <ResourceState
        status={status}
        error={error}
        onRetry={retry}
        empty={Boolean(data) && !data.advisor && !data.booking}
        emptyTitle="No advisor yet"
        emptyDescription="Office hours appear here once a coordinator assigns you an advisor."
      >
        {data && (
          <>
            {data.advisor && (
              <section className="panel">
                <h2>Your advisor</h2>
                <dl className="metric-grid">
                  <div><dt className="detail-label">Name</dt><dd className="detail-value">{data.advisor.fullName}</dd></div>
                  <div><dt className="detail-label">Email</dt><dd className="detail-value">{data.advisor.email}</dd></div>
                </dl>
              </section>
            )}
            <section className="panel">
              <h2>Your booking</h2>
              {data.booking ? (
                <>
                  <dl className="detail-grid">
                    <div className="detail-item"><dt className="detail-label">When</dt><dd className="detail-value"><time dateTime={data.booking.startsAt}>{formatTimeSlot(data.booking.startsAt, data.booking.endsAt)}</time></dd></div>
                    <div className="detail-item"><dt className="detail-label">Location</dt><dd className="detail-value">{data.booking.location}</dd></div>
                    <div className="detail-item"><dt className="detail-label">Cancel before</dt><dd className="detail-value"><time dateTime={data.booking.bookingClosesAt}>{formatDateTime(data.booking.bookingClosesAt)}</time></dd></div>
                  </dl>
                  {data.booking.canCancel ? (
                    <div className="office-hours-actions">
                      <button type="button" className="button button-secondary" onClick={() => { setMessage(null); setCancelling(true); }}><Undo2 size={16} aria-hidden="true" />Cancel booking</button>
                    </div>
                  ) : (
                    <p className="muted">It starts in less than {noticeHours} hours, so it can no longer be cancelled.</p>
                  )}
                </>
              ) : (
                <p className="muted">You have no upcoming office hour. Book one of the free slots below.</p>
              )}
            </section>
            {data.advisor && (
              <section className="panel">
                <h2>Free office hours</h2>
                <DataTable
                  caption={`Free office hours with ${data.advisor.fullName}`}
                  columns={columns}
                  rows={data.items}
                  emptyTitle="No free office hours"
                  emptyDescription="Free slots appear here when your advisor publishes them."
                />
              </section>
            )}
            {data.past.length > 0 && (
              <section className="panel">
                <h2>Past office hours</h2>
                <DataTable caption="Past office hours" columns={pastColumns} rows={data.past} />
              </section>
            )}
          </>
        )}
      </ResourceState>
      {booking && (
        <ConfirmationDialog
          open
          title="Book this office hour?"
          confirmLabel="Book office hour"
          tone="primary"
          onCancel={() => setBooking(null)}
          onConfirm={confirmBook}
        >
          <p>
            You are booking {formatTimeSlot(booking.startsAt, booking.endsAt)} in {booking.location}. Your advisor is notified.
            You can cancel until <time dateTime={booking.bookingClosesAt}>{formatDateTime(booking.bookingClosesAt)}</time>.
          </p>
        </ConfirmationDialog>
      )}
      {cancelling && data?.booking && (
        <ConfirmationDialog
          open
          title="Cancel this booking?"
          confirmLabel="Cancel booking"
          tone="danger"
          onCancel={() => setCancelling(false)}
          onConfirm={confirmCancel}
        >
          <p>Your office hour on {formatTimeSlot(data.booking.startsAt, data.booking.endsAt)} will be cancelled and the slot becomes free for other students. Your advisor is notified.</p>
        </ConfirmationDialog>
      )}
    </section>
  );
}
