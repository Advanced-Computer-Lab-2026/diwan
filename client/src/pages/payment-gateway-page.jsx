import { useState } from 'react';
import { CircleX, CreditCard, Undo2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getSimulatedGatewaySession, updateSimulatedGatewaySession } from '../services/payment-service.js';
import { formatEgp } from '../utils/format.js';
import '../styles/payments.css';

const ACTIONS = {
  pay: { title: 'Pay this amount?', confirmLabel: 'Pay now', tone: 'primary', body: 'The sandbox gateway approves the payment and returns you to Diwan.' },
  decline: { title: 'Decline this payment?', confirmLabel: 'Decline payment', tone: 'danger', body: 'The sandbox gateway rejects the payment as a bank would. Nothing is charged.' },
  cancel: { title: 'Cancel this payment?', confirmLabel: 'Cancel payment', tone: 'danger', body: 'You return to Diwan without paying. Nothing is charged.' },
};

// /payment-gateway/:sessionId (req 91, 93): the simulated third-party gateway used when Stripe test mode is not set up.
// It asks for no card details, so none can be stored.
export default function PaymentGatewayPage() {
  const { sessionId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data, status, error, retry } = useResource(getSimulatedGatewaySession, [sessionId]);
  const [action, setAction] = useState(null);
  const session = data?.session;

  async function confirm() {
    await updateSimulatedGatewaySession(user, sessionId, action);
    navigate(`/my-payments/${session.paymentId}?return=${action === 'cancel' ? 'cancel' : 'done'}`, { replace: true });
  }

  const isOpen = session?.status === 'open';
  return (
    <section className="page-stack payment-sandbox" aria-label="Sandbox payment gateway">
      <PageHeading
        eyebrow="Finance"
        title="Sandbox payment gateway"
        description="This stands in for a third-party payment gateway. No card details are asked for or stored."
        backTo={session ? `/my-payments/${session.paymentId}` : '/my-payments'}
        backLabel="Back to Diwan payments"
      />
      <ResourceState status={status} error={error} onRetry={retry}>
        {session && (
          <section className="panel" aria-labelledby="gateway-summary">
            <div className="panel-header"><h2 id="gateway-summary">Payment summary</h2></div>
            <dl className="metric-grid">
              <div className="metric"><dt className="detail-label">Amount</dt><dd>{formatEgp(session.amount)}</dd></div>
            </dl>
            <p>{session.description}</p>
            {isOpen ? (
              <div className="payment-actions">
                <button type="button" className="button button-secondary" onClick={() => setAction('cancel')}><Undo2 size={16} aria-hidden="true" />Cancel payment</button>
                <button type="button" className="button button-secondary" onClick={() => setAction('decline')}><CircleX size={16} aria-hidden="true" />Decline payment</button>
                <button type="button" className="button button-primary" onClick={() => setAction('pay')}><CreditCard size={16} aria-hidden="true" />Pay {formatEgp(session.amount)}</button>
              </div>
            ) : (
              <>
                <p className="muted">This payment session is already finished.</p>
                <div className="button-row"><Link className="button button-secondary" to={`/my-payments/${session.paymentId}?return=done`}>Return to Diwan</Link></div>
              </>
            )}
          </section>
        )}
      </ResourceState>
      <ConfirmationDialog
        open={Boolean(action)}
        title={action ? ACTIONS[action].title : ''}
        confirmLabel={action ? ACTIONS[action].confirmLabel : ''}
        tone={action ? ACTIONS[action].tone : 'primary'}
        onCancel={() => setAction(null)}
        onConfirm={confirm}
      >
        <p>{action ? ACTIONS[action].body : ''}</p>
      </ConfirmationDialog>
    </section>
  );
}
