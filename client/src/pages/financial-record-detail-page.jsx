import { useState } from 'react';
import { Banknote, CircleX } from 'lucide-react';
import { useParams, useSearchParams } from 'react-router-dom';
import { NoteField } from '../components/note-field.jsx';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { financialRecordStatus, financialRecordsReturnPath, getFinancialRecord, reverseFinancialRecord } from '../services/financial-record-service.js';
import { formatCreditHours, formatDateTime, formatEgp } from '../utils/format.js';
import '../styles/financial-records.css';

const COURSE_COLUMNS = [
  { key: 'code', label: 'Code', render: (row) => <span className="course-code">{row.code}</span> },
  { key: 'name', label: 'Course' },
  { key: 'hours', label: 'Credit hours', render: (row) => formatCreditHours(row.creditHours) },
  { key: 'type', label: 'Type', render: (row) => (row.isRepeated ? 'Repeated' : 'New') },
  { key: 'price', label: 'Price per hour', render: (row) => formatEgp(row.pricePerHour) },
  { key: 'subtotal', label: 'Subtotal', render: (row) => formatEgp(row.subtotal) },
];

const Item = ({ label, children }) => (
  <div className="detail-item"><dt className="detail-label">{label}</dt><dd className="detail-value">{children}</dd></div>
);

// /financial-records/:recordId (req 101-102)
export default function FinancialRecordDetailPage() {
  const { recordId } = useParams();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(getFinancialRecord, [recordId]);
  const [reversing, setReversing] = useState(false);
  const [responseNote, setResponseNote] = useState('');
  const [message, setMessage] = useState(null);

  const record = data?.record;
  const isPayment = record?.kind === 'Payment';
  const verb = isPayment ? 'Refund payment' : 'Cancel deferred charge';
  const displayStatus = record && financialRecordStatus(record);

  async function confirmReversal() {
    await reverseFinancialRecord(user, recordId, { responseNote });
    setMessage(isPayment
      ? `${formatEgp(record.amount)} was refunded to the student's wallet and the extra hours were removed. The student has been notified.`
      : 'The deferred charge was removed from the next installment and the extra hours were removed. The student has been notified.');
    setReversing(false);
    retry();
  }

  return (
    <section className="page-stack" aria-label="Financial record">
      <PageHeading
        eyebrow="Finance"
        title={record ? `${record.reference} for ${record.student.fullName}` : 'Financial record'}
        description={record?.canReverse
          ? isPayment ? 'The refund credits the student’s wallet and removes the extra hours.' : 'Cancelling removes the charge from the next installment and removes the extra hours.'
          : 'Review the charge and the courses it covers.'}
        backTo={financialRecordsReturnPath(params.get('returnTo'))}
        backLabel="Back to financial records"
        actions={record?.canReverse && (
          <button type="button" className="button button-primary" onClick={() => setReversing(true)}>
            {isPayment ? <Banknote size={16} aria-hidden="true" /> : <CircleX size={16} aria-hidden="true" />}{verb}
          </button>
        )}
      />
      {message && <div className="notice" role="status">{message}</div>}
      <ResourceState status={status} error={error} onRetry={retry}>
        {record && (
          <>
            <section className="panel" aria-labelledby="record-details">
              <div className="panel-header"><h2 id="record-details">Record details</h2><StatusBadge status={displayStatus} /></div>
              <dl className="detail-grid">
                <Item label="Student">{record.student.fullName} ({record.student.studentId})</Item>
                <Item label="Student email">{record.student.email}</Item>
                <Item label="Request ID">{record.request.id}</Item>
                <Item label="Term">{record.request.term.season} {record.request.term.academicYear}</Item>
                <Item label="Amount">{formatEgp(record.amount)}</Item>
                <Item label="Settlement option">{record.settlementOption}</Item>
                <Item label={isPayment ? 'Transaction reference' : 'Deferred-charge reference'}>{record.reference}</Item>
                {isPayment && <Item label="Payment method">{record.method === 'Wallet' ? 'Wallet' : 'Payment gateway'}</Item>}
                {isPayment && <Item label="Gateway reference">{record.gatewayReference ?? 'Not available'}</Item>}
                {!isPayment && <Item label="Installment">{record.installment.season} {record.installment.academicYear}</Item>}
                <Item label={isPayment ? 'Payment date' : 'Confirmation date'}><time dateTime={record.date}>{formatDateTime(record.date)}</time></Item>
                {!record.canReverse && record.request.settlementStatus !== displayStatus && <Item label="Request payment status"><StatusBadge status={record.request.settlementStatus} /></Item>}
              </dl>
            </section>
            {record.reversal && (
              <section className="panel" aria-labelledby="record-reversal">
                <div className="panel-header"><h2 id="record-reversal">Request info</h2></div>
                <dl className="detail-grid">
                  <Item label="Requested by">{record.reversal.requestedBy ?? 'Not available'}</Item>
                  <Item label="Requested on"><time dateTime={record.reversal.requestedAt}>{formatDateTime(record.reversal.requestedAt)}</time></Item>
                  <Item label="Advisor's reason">{record.reversal.note}</Item>
                  <Item label="Completed by">{record.reversal.decidedBy ?? 'Not yet'}</Item>
                  <Item label="Completed on">{record.reversal.decidedAt ? <time dateTime={record.reversal.decidedAt}>{formatDateTime(record.reversal.decidedAt)}</time> : 'Not yet'}</Item>
                  <Item label="Response note">{record.reversal.responseNote || 'Not available'}</Item>
                </dl>
              </section>
            )}
            <section className="panel" aria-labelledby="record-courses">
              <div className="panel-header"><h2 id="record-courses">Courses</h2><span className="muted">{formatCreditHours(record.request.totalHours)}</span></div>
              <DataTable caption="Courses in this charge" columns={COURSE_COLUMNS} rows={record.request.courses} />
            </section>
          </>
        )}
      </ResourceState>
      <ConfirmationDialog
        open={reversing}
        title={isPayment ? 'Refund this payment?' : 'Cancel this deferred charge?'}
        confirmLabel={verb}
        tone="danger"
        onCancel={() => setReversing(false)}
        onConfirm={confirmReversal}
      >
        <p>
          {isPayment
            ? `${record ? formatEgp(record.amount) : ''} is credited to the student's wallet.`
            : 'The amount is removed from the next installment; the wallet is not credited.'}
          {' '}The extra hours and their courses are removed from the student&apos;s schedule. This cannot be undone.
        </p>
        <NoteField
          id="reversal-note"
          label="Response note (optional)"
          placeholder="Add any details about the reversal decision."
          value={responseNote}
          onChange={(event) => setResponseNote(event.target.value)}
        />
      </ConfirmationDialog>
    </section>
  );
}
