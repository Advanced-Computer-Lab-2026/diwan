import { ArrowRight, CreditCard } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getMyExtraHoursRequests } from '../services/extra-hours-service.js';
import { getMyPayments } from '../services/payment-service.js';
import { formatCreditHours, formatDateTime, formatEgp } from '../utils/format.js';
import { PAYABLE_STATUSES } from './extra-hours-payment-page.jsx';
import '../styles/payments.css';

const courseCodes = (courses) => courses.map(({ code }) => code).join(', ');

const methodLabel = (record) => {
  if (record.kind === 'Deferred charge') return 'Next installment';
  return record.method === 'Wallet' ? 'Wallet' : 'Payment gateway';
};

const RECORD_COLUMNS = [
  { key: 'reference', label: 'Reference', render: (row) => <Link className="inline-link" to={`/my-payments/${row.id}`}>{row.reference}</Link> },
  { key: 'courses', label: 'Courses', render: (row) => <span className="course-code">{courseCodes(row.request.courses)}</span> },
  { key: 'amount', label: 'Amount', render: (row) => formatEgp(row.amount) },
  { key: 'option', label: 'Settlement option', render: (row) => row.settlementOption },
  { key: 'method', label: 'Paid with', render: methodLabel },
  { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
  { key: 'date', label: 'Date', render: (row) => <time dateTime={row.date}>{formatDateTime(row.date)}</time> },
  {
    key: 'open',
    label: <span className="sr-only">Open</span>,
    render: (row) => (
      <Link className="button button-quiet" to={`/my-payments/${row.id}`} aria-label={`Open ${row.reference}`}>
        Open<ArrowRight size={15} aria-hidden="true" />
      </Link>
    ),
  },
];

const DUE_COLUMNS = [
  { key: 'courses', label: 'Courses', render: (row) => <span className="course-code">{courseCodes(row.courses)}</span> },
  { key: 'hours', label: 'Hours', render: (row) => formatCreditHours(row.totalHours) },
  { key: 'cost', label: 'Amount due', render: (row) => formatEgp(row.totalCost) },
  { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.settlementStatus} /> },
  {
    key: 'settle',
    label: <span className="sr-only">Choose payment</span>,
    render: (row) => (
      <Link className="button button-quiet" to={`/my-extra-hours-requests/${row.id}/payment`} aria-label={`Choose how to pay for ${courseCodes(row.courses)}`}>
        <CreditCard size={15} aria-hidden="true" />Choose how to pay
      </Link>
    ),
  },
];

// /my-payments (req 97): payments and deferred charges, and approved requests still waiting for a choice
export default function MyPaymentsPage() {
  const payments = useResource(getMyPayments, []);
  const requests = useResource(getMyExtraHoursRequests, []);
  const due = (requests.data?.items ?? []).filter((request) => request.status === 'Approved' && PAYABLE_STATUSES.includes(request.settlementStatus));
  const status = payments.status === 'success' ? requests.status : payments.status;

  return (
    <section className="page-stack" aria-label="My payments">
      <PageHeading
        eyebrow="Finance"
        title="My payments"
        description="Your extra-hours payments and deferred charges. Approved extra hours activate only after you pay or defer them."
        backTo="/"
        backLabel="Back to overview"
        actions={<Link className="button button-secondary" to="/wallet">My wallet</Link>}
      />
      <ResourceState status={status} error={payments.error ?? requests.error} onRetry={() => { payments.retry(); requests.retry(); }}>
        {payments.data && (
          <>
            {due.length > 0 && (
              <section className="panel" aria-labelledby="payments-due">
                <div className="panel-header"><h2 id="payments-due">Waiting for your choice</h2></div>
                <DataTable caption="Approved extra hours waiting for a payment choice" columns={DUE_COLUMNS} rows={due} />
              </section>
            )}
            <section className="panel" aria-labelledby="payments-history">
              <div className="panel-header"><h2 id="payments-history">Payment and deferred-charge history</h2></div>
              <DataTable
                caption="Payment and deferred-charge history"
                columns={RECORD_COLUMNS}
                rows={payments.data.items}
                rowTo={(row) => `/my-payments/${row.id}`}
                emptyTitle="No payments yet"
                emptyDescription="A record appears here when you pay or defer approved extra hours."
              />
            </section>
          </>
        )}
      </ResourceState>
    </section>
  );
}
