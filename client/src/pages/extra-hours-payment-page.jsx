import { useState } from 'react';
import { CreditCard } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import ExtraHoursRequestDetails from '../components/extra-hours-request-details.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getMyExtraHoursRequests } from '../services/extra-hours-service.js';
import { createPayment } from '../services/payment-service.js';
import { getMyWallet } from '../services/wallet-service.js';
import { formatCreditHours, formatEgp } from '../utils/format.js';
import '../styles/payments.css';

// Req 90-93: a request can be settled while it awaits a choice or after a failed gateway payment
export const PAYABLE_STATUSES = ['Awaiting Payment Choice', 'Failed'];

const CHOICES = {
  wallet: {
    label: 'Pay now from my wallet',
    description: 'The amount is taken from your wallet balance at once.',
    body: { settlementOption: 'Pay Now', method: 'Wallet' },
    title: (amount) => `Pay ${amount} from your wallet?`,
    confirmLabel: 'Pay from wallet',
  },
  gateway: {
    label: 'Pay now through the payment gateway',
    description: 'You continue on the sandbox payment gateway. Diwan never sees or stores your card details.',
    body: { settlementOption: 'Pay Now', method: 'Gateway' },
    title: (amount) => `Pay ${amount} through the payment gateway?`,
    confirmLabel: 'Continue to gateway',
  },
  installment: {
    label: 'Add it to my next installment',
    description: 'Nothing is charged now. The amount is added to your next university installment.',
    body: { settlementOption: 'Next Installment' },
    title: (amount) => `Add ${amount} to your next installment?`,
    confirmLabel: 'Add to installment',
  },
};

// What confirming does, and what cannot be undone
const dialogBody = (choice) => (choice === 'installment'
  ? 'Your extra hours and courses are activated now, and the amount is added to your next installment. Only your Advisor can ask for it to be cancelled.'
  : 'Your extra hours and courses are activated once the payment succeeds. A paid charge can only be refunded through your Advisor.');

// /my-extra-hours-requests/:requestId/payment (req 88, 90-93)
export default function ExtraHoursPaymentPage() {
  const { requestId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const requests = useResource(getMyExtraHoursRequests, []);
  const wallet = useResource(getMyWallet, []);
  const [choice, setChoice] = useState('');
  const [confirming, setConfirming] = useState(false);

  const request = requests.data?.items.find(({ id }) => id === requestId);
  const isPayable = request?.status === 'Approved' && PAYABLE_STATUSES.includes(request.settlementStatus);
  const amount = request ? formatEgp(request.totalCost) : '';
  const canUseWallet = wallet.data ? wallet.data.balance >= (request?.totalCost ?? 0) : false;
  const status = requests.status === 'success' ? wallet.status : requests.status;

  async function confirm() {
    const { record, checkoutUrl } = await createPayment(user, { requestId, ...CHOICES[choice].body });
    if (checkoutUrl) {
      // The simulated gateway is a page of this app; Stripe's hosted checkout is not
      if (checkoutUrl.startsWith('/')) navigate(checkoutUrl);
      else window.location.assign(checkoutUrl);
      return;
    }
    navigate(`/my-payments/${record.id}`, {
      state: {
        message: record.kind === 'Deferred charge'
          ? `${amount} was added to your next installment. Your extra hours are now active.`
          : `You paid ${amount} from your wallet. Your extra hours are now active.`,
      },
    });
  }

  return (
    <section className="page-stack" aria-label="Settle extra hours">
      <PageHeading
        eyebrow="Finance"
        title="Settle extra hours"
        description="Pay the approved amount now, or add it to your next installment. The hours and courses activate only after one of these."
        backTo={`/my-extra-hours-requests/${requestId}`}
        backLabel="Back to the request"
      />
      <ResourceState
        status={status}
        error={requests.error ?? wallet.error}
        onRetry={() => { requests.retry(); wallet.retry(); }}
        empty={!request}
        emptyTitle="Request not found"
        emptyDescription="This request does not exist or is not yours."
      >
        {request && (
          <>
            <section className="panel" aria-labelledby="payment-due">
              <div className="panel-header"><h2 id="payment-due">Amount due</h2><StatusBadge status={request.settlementStatus ?? request.status} /></div>
              <dl className="metric-grid">
                <div className="metric"><dt className="detail-label">Extra hours</dt><dd>{formatCreditHours(request.totalHours)}</dd></div>
                <div className="metric"><dt className="detail-label">Total cost</dt><dd>{formatEgp(request.totalCost)}</dd></div>
                <div className="metric"><dt className="detail-label">Wallet balance</dt><dd>{formatEgp(wallet.data?.balance)}</dd></div>
              </dl>
              {request.settlementStatus === 'Failed' && (
                <p className="notice notice-warning" role="note">Your last gateway payment failed. Nothing was charged; you can try again or choose another option.</p>
              )}
            </section>

            {isPayable ? (
              <form className="panel" aria-labelledby="payment-choose" onSubmit={(event) => { event.preventDefault(); if (choice) setConfirming(true); }}>
                <div className="panel-header"><h2 id="payment-choose">Choose how to settle</h2></div>
                <fieldset className="payment-choices">
                  <legend>Settlement option</legend>
                  {Object.entries(CHOICES).map(([value, option]) => {
                    const disabled = value === 'wallet' && !canUseWallet;
                    return (
                      <label className="payment-choice" key={value} htmlFor={`payment-choice-${value}`}>
                        <input id={`payment-choice-${value}`} type="radio" name="settlement" value={value} checked={choice === value} disabled={disabled} onChange={() => setChoice(value)} />
                        <span className="payment-choice-title">{option.label}</span>
                        <span className="payment-choice-description">
                          {disabled ? `Your wallet balance (${formatEgp(wallet.data?.balance)}) is less than ${amount}.` : option.description}
                        </span>
                      </label>
                    );
                  })}
                </fieldset>
                <div className="payment-actions">
                  <Link className="button button-secondary" to={`/my-extra-hours-requests/${requestId}`}>Cancel</Link>
                  <button type="submit" className="button button-primary" disabled={!choice}><CreditCard size={16} aria-hidden="true" />Continue to payment</button>
                </div>
              </form>
            ) : (
              <section className="panel" aria-labelledby="payment-settled">
                <div className="panel-header"><h2 id="payment-settled">Nothing to settle</h2></div>
                <p className="muted">
                  {request.status === 'Approved'
                    ? `This request is already settled: ${request.settlementStatus}.`
                    : 'Only a request the Coordinator approved can be settled.'}
                </p>
                <div className="button-row"><Link className="button button-secondary" to="/my-payments">View my payments</Link></div>
              </section>
            )}

            <ExtraHoursRequestDetails request={{ ...request, history: request.history.map((entry, index) => ({ ...entry, key: index })) }} />
          </>
        )}
      </ResourceState>
      <ConfirmationDialog
        open={confirming}
        title={choice ? CHOICES[choice].title(amount) : ''}
        confirmLabel={choice ? CHOICES[choice].confirmLabel : ''}
        tone="primary"
        onCancel={() => setConfirming(false)}
        onConfirm={confirm}
      >
        <p>{dialogBody(choice)}</p>
      </ConfirmationDialog>
    </section>
  );
}
