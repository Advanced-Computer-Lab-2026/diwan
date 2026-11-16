import { useEffect, useRef, useState } from 'react';
import { CreditCard, Download, Printer, Undo2 } from 'lucide-react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { cancelPayment, confirmPayment, getMyPayment } from '../services/payment-service.js';
import { downloadPaymentReceipt, receiptRows, receiptTitle } from '../services/payment-receipt-pdf.js';
import { formatCreditHours, formatEgp } from '../utils/format.js';
import { PAYABLE_STATUSES } from './extra-hours-payment-page.jsx';
import '../styles/payments.css';

const COURSE_COLUMNS = [
  { key: 'code', label: 'Code', render: (row) => <span className="course-code">{row.code}</span> },
  { key: 'name', label: 'Course' },
  { key: 'hours', label: 'Credit hours', render: (row) => formatCreditHours(row.creditHours) },
  { key: 'price', label: 'Price per hour', render: (row) => formatEgp(row.pricePerHour) },
  { key: 'subtotal', label: 'Subtotal', render: (row) => formatEgp(row.subtotal) },
];

const RETURN_MESSAGES = {
  Paid: 'Your payment succeeded. Your extra hours are now active.',
  Failed: 'The payment gateway declined the payment. Nothing was charged; you can try again or choose another option.',
  Cancelled: 'The gateway payment was cancelled. Nothing was charged; you can try again or choose another option.',
};

const description = (record) => {
  if (record.kind === 'Deferred charge') return 'This confirms the amount added to your next installment. It is not a paid receipt.';
  if (record.status === 'Pending') return 'This payment is still open on the payment gateway.';
  return record.status === 'Paid' || record.status === 'Refunded' ? 'Proof of your extra-hours payment.' : 'This payment attempt did not go through. Nothing was charged.';
};

// /my-payments/:paymentId (req 91, 93, 94): a receipt or deferral confirmation; the gateway also returns here
export default function MyPaymentPage() {
  const { paymentId } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const { data, status, error, retry } = useResource(getMyPayment, [paymentId]);
  const [message, setMessage] = useState(location.state?.message ?? null);
  const [returnError, setReturnError] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [downloadError, setDownloadError] = useState(null);
  const handled = useRef(false);
  const returned = params.get('return');

  // Back from the gateway: ask the server what happened, once
  useEffect(() => {
    if (!returned || handled.current) return;
    handled.current = true;
    const settle = returned === 'cancel' ? cancelPayment : confirmPayment;
    settle(user, paymentId).then(
      ({ record }) => { setMessage(RETURN_MESSAGES[record.status] ?? null); setParams({}, { replace: true }); retry(); },
      (failure) => { setReturnError(failure.message); setParams({}, { replace: true }); retry(); },
    );
  }, [returned, user, paymentId, setParams, retry]);

  async function confirmCancel() {
    const { record } = await cancelPayment(user, paymentId);
    setMessage(RETURN_MESSAGES[record.status] ?? null);
    setCancelling(false);
    retry();
  }

  async function download() {
    setDownloadError(null);
    try { await downloadPaymentReceipt(data.record); } catch (failure) { setDownloadError(failure.message); }
  }

  const record = data?.record;
  const isSettled = record && (record.kind === 'Deferred charge' || ['Paid', 'Refunded'].includes(record.status));
  const canRetry = record && ['Failed', 'Cancelled'].includes(record.status) && PAYABLE_STATUSES.includes(record.request.settlementStatus);

  let actions = null;
  if (isSettled) {
    actions = (
      <>
        <button type="button" className="button button-secondary" onClick={() => window.print()}><Printer size={16} aria-hidden="true" />Print</button>
        <button type="button" className="button button-primary" onClick={download}><Download size={16} aria-hidden="true" />Download PDF</button>
      </>
    );
  } else if (record?.status === 'Pending') {
    actions = <button type="button" className="button button-secondary" onClick={() => setCancelling(true)}><Undo2 size={16} aria-hidden="true" />Cancel payment</button>;
  } else if (canRetry) {
    actions = <Link className="button button-primary" to={`/my-extra-hours-requests/${record.request.id}/payment`}><CreditCard size={16} aria-hidden="true" />Retry payment</Link>;
  }

  return (
    <section className="page-stack payment-receipt" aria-label="Payment record">
      <PageHeading
        eyebrow="Finance"
        title={record ? receiptTitle(record) : 'Payment record'}
        description={record ? description(record) : undefined}
        backTo="/my-payments"
        backLabel="Back to my payments"
        actions={actions}
      />
      {message && <div className="notice" role="status">{message}</div>}
      {(returnError || downloadError) && <div className="form-error" role="alert">{returnError || downloadError}</div>}
      <ResourceState status={returned ? 'loading' : status} error={error} onRetry={retry}>
        {record && (
          <>
            <section className="panel" aria-labelledby="receipt-details">
              <div className="panel-header"><h2 id="receipt-details">{record.kind === 'Deferred charge' ? 'Confirmation details' : 'Payment details'}</h2><StatusBadge status={record.status} /></div>
              <dl className="detail-grid">
                {receiptRows(record).filter(([label]) => label !== 'Status').map(([label, value]) => (
                  <div className="detail-item" key={label}><dt className="detail-label">{label}</dt><dd className="detail-value">{value}</dd></div>
                ))}
              </dl>
              {record.reversal && (
                <p className="muted">
                  {record.reversal.decidedAt
                    ? `${record.status === 'Refunded' ? 'Refunded to your wallet' : 'Cancelled'} by ${record.reversal.decidedBy}. ${record.reversal.responseNote}`
                    : `Your Advisor asked for this charge to be cancelled: ${record.reversal.note}`}
                </p>
              )}
            </section>
            <section className="panel" aria-labelledby="receipt-courses">
              <div className="panel-header"><h2 id="receipt-courses">Courses</h2></div>
              <DataTable caption="Courses in this charge" columns={COURSE_COLUMNS} rows={record.request.courses} />
            </section>
          </>
        )}
      </ResourceState>
      <ConfirmationDialog open={cancelling} title="Cancel this payment?" confirmLabel="Cancel payment" tone="danger" onCancel={() => setCancelling(false)} onConfirm={confirmCancel}>
        <p>The open gateway checkout is closed and nothing is charged. You can then pay again or choose another option.</p>
      </ConfirmationDialog>
    </section>
  );
}
