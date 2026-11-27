import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getMyWallet } from '../services/wallet-service.js';

const formatEgp = (amount) => `EGP ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const formatDate = (date) => new Date(date).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

const columns = [
  { key: 'createdAt', label: 'Date', render: (row) => formatDate(row.createdAt) },
  {
    key: 'type',
    label: 'Type',
    render: (row) => (row.type === 'credit' ? <Badge tone="success">Refund credit</Badge> : <Badge tone="warning">Payment debit</Badge>),
  },
  { key: 'reference', label: 'Related request or payment' },
  { key: 'amount', label: 'Amount', render: (row) => `${row.type === 'credit' ? '+' : '−'} ${formatEgp(row.amount)}` },
  { key: 'balanceAfter', label: 'Resulting balance', render: (row) => formatEgp(row.balanceAfter) },
];

export default function WalletPage() {
  const { data: wallet, status, error, retry } = useResource(getMyWallet);

  return (
    <section className="page-stack" aria-label="My wallet">
      <PageHeading
        eyebrow="Finance"
        title="My wallet"
        description="Your wallet balance, refund credits and payment debits."
        backTo="/"
        backLabel="Back to overview"
      />
      <ResourceState status={status} error={error} onRetry={retry}>
        {wallet && (
          <section className="panel" aria-labelledby="wallet-heading">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Wallet</p>
                <h2 id="wallet-heading">Balance and transactions</h2>
              </div>
              <Link className="button button-secondary" to="/my-payments">View payments<ArrowRight size={16} aria-hidden="true" /></Link>
            </div>
            <dl className="metric-grid">
              <div className="metric"><dt className="detail-label">Current balance</dt><dd>{formatEgp(wallet.balance)}</dd></div>
              <div className="metric"><dt className="detail-label">Transactions</dt><dd>{wallet.transactions.length}</dd></div>
            </dl>
            <DataTable
              caption="Wallet transaction history"
              columns={columns}
              rows={wallet.transactions}
              emptyTitle="No transactions yet"
              emptyDescription="Refund credits and payment debits will appear here."
            />
          </section>
        )}
      </ResourceState>
    </section>
  );
}
