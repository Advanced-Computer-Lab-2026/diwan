import { useState } from 'react';
import { ArrowRight, CreditCard, Undo2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { NoteField } from './note-field.jsx';
import ConfirmationDialog from './confirmation-dialog.jsx';
import { DataTable } from './data-table.jsx';
import { ResourceState } from './resource-state.jsx';
import { StatusBadge } from './status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { createReversalRequest, financialRecordStatus, listRequestFinancialRecords } from '../services/financial-record-service.js';
import { formatDateTime, formatEgp } from '../utils/format.js';
import '../styles/payments.css';

const PAYABLE_STATUSES = ['Awaiting Payment Choice', 'Failed'];
const LIVE_STATUSES = ['Paid', 'Deferred to Next Installment'];

// Req 88, 90: the student's way from an approved request to settling it
function StudentSettlement({ request }) {
  const isPayable = PAYABLE_STATUSES.includes(request.settlementStatus);
  return (
    <section className="panel" aria-labelledby="settlement-student">
      <div className="panel-header"><h2 id="settlement-student">Payment</h2><StatusBadge status={request.settlementStatus} /></div>
      <p className="muted">
        {isPayable
          ? `Settle ${formatEgp(request.totalCost)} to activate these extra hours: pay now from your wallet or the payment gateway, or add it to your next installment.`
          : 'This request is settled. Your receipt or deferral confirmation is in your payments.'}
      </p>
      <div className="button-row">
        {isPayable
          ? <Link className="button button-primary" to={`/my-extra-hours-requests/${request.id}/payment`}><CreditCard size={16} aria-hidden="true" />Choose how to pay</Link>
          : <Link className="button button-secondary" to="/my-payments">View my payments</Link>}
      </div>
    </section>
  );
}

// Req 95, 102: staff see the request's charges; the student's Advisor can ask for a paid or deferred one to be cancelled
function StaffSettlement({ request }) {
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(listRequestFinancialRecords, [request.id]);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [message, setMessage] = useState(null);
  const records = data?.items ?? [];
  const live = records.find((record) => LIVE_STATUSES.includes(record.status));
  const canAsk = user.role === 'advisor' && live && !live.reversal;

  const columns = [
    { key: 'reference', label: 'Reference', render: (row) => (user.role === 'coordinator'
      ? <Link className="inline-link" to={`/financial-records/${row.id}`}>{row.reference}</Link>
      : row.reference) },
    { key: 'option', label: 'Settlement option', render: (row) => row.settlementOption },
    { key: 'amount', label: 'Amount', render: (row) => formatEgp(row.amount) },
    { key: 'status', label: 'Status', render: (row) => <StatusBadge status={financialRecordStatus(row)} /> },
    { key: 'cancellation', label: 'Request info', render: (row) => {
      if (!row.reversal) return 'Not requested';
      return row.reversal.decidedAt ? `Completed by ${row.reversal.decidedBy}` : `Requested by ${row.reversal.requestedBy}`;
    } },
    { key: 'date', label: 'Date', render: (row) => <time dateTime={row.date}>{formatDateTime(row.date)}</time> },
  ];

  async function confirmAsk() {
    if (!note.trim()) throw new Error('Enter the reason for the cancellation.');
    await createReversalRequest(user, { requestId: request.id, note });
    setMessage('The cancellation was requested. A Coordinator will refund or cancel the charge.');
    setAsking(false);
    retry();
  }

  return (
    <section className="panel" aria-labelledby="settlement-staff">
      <div className="panel-header">
        <h2 id="settlement-staff">Payments and deferred charges</h2>
        {canAsk && <button type="button" className="button button-secondary" onClick={() => setAsking(true)}><Undo2 size={16} aria-hidden="true" />Request cancellation</button>}
        {user.role === 'coordinator' && live && <Link className="button button-quiet" to={`/financial-records/${live.id}`}>Open financial record<ArrowRight size={15} aria-hidden="true" /></Link>}
      </div>
      {message && <div className="notice" role="status">{message}</div>}
      <ResourceState status={status} error={error} onRetry={retry}>
        <DataTable
          caption="Payments and deferred charges of this request"
          columns={columns}
          rows={records}
          emptyTitle="Not settled yet"
          emptyDescription="The student has not paid or deferred this request yet. No extra hours are active."
        />
      </ResourceState>
      <ConfirmationDialog open={asking} title="Request cancellation of this charge?" confirmLabel="Request cancellation" tone="danger" onCancel={() => setAsking(false)} onConfirm={confirmAsk}>
        <p>A Coordinator will {live?.kind === 'Payment' ? 'refund the payment to the student\'s wallet' : 'remove the deferred charge from the next installment'} and remove the extra hours. The request cannot be taken back.</p>
        <NoteField
          id="reversal-request-note"
          label="Reason"
          placeholder="Explain why the charge should be cancelled."
          required
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </ConfirmationDialog>
    </section>
  );
}

// Shown on an approved extra-hours request (group 7's pages): how it is settled and what can be done next
export default function ExtraHoursSettlementPanel({ request }) {
  const { user } = useAuth();
  if (request.status !== 'Approved') return null;
  return user.role === 'advising-student' ? <StudentSettlement request={request} /> : <StaffSettlement request={request} />;
}
