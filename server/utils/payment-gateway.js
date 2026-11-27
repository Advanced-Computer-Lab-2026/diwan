import { randomUUID } from 'node:crypto';

// Req 91: the third-party gateway is a sandbox. With STRIPE_SECRET_KEY set this is Stripe's test mode
// (hosted Checkout, so card details never reach Diwan); without it, an in-app simulated gateway is used,
// which is what the tests run against. Callers only see { sessionId, checkoutUrl } and a session status.
const STRIPE_API = 'https://api.stripe.com/v1';
const simulatedSessions = new Map();

export const isStripeEnabled = () => Boolean(process.env.STRIPE_SECRET_KEY);

const stripe = async (method, path, params) => {
  const response = await fetch(`${STRIPE_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      ...(params && { 'Content-Type': 'application/x-www-form-urlencoded' }),
    },
    ...(params && { body: new URLSearchParams(params) }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`Stripe ${method} ${path} failed: ${data?.error?.message ?? response.status}`);
  return data;
};

// Stripe reports 'open', 'complete' or 'expired' and whether it was paid; the simulated gateway can also decline
const stripeStatus = (session) => {
  if (session.payment_status === 'paid') return 'paid';
  return session.status === 'expired' ? 'expired' : 'open';
};

// Starts a checkout for `amount` EGP and returns where to send the student
export const createCheckoutSession = async ({ paymentId, studentId, amount, description, successUrl, cancelUrl }) => {
  if (isStripeEnabled()) {
    const session = await stripe('POST', '/checkout/sessions', {
      mode: 'payment',
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'egp',
      // Stripe takes the smallest currency unit (piasters)
      'line_items[0][price_data][unit_amount]': String(Math.round(amount * 100)),
      'line_items[0][price_data][product_data][name]': description,
      client_reference_id: paymentId,
      success_url: successUrl,
      cancel_url: cancelUrl,
    });
    return { sessionId: session.id, checkoutUrl: session.url };
  }
  const sessionId = `sim_${randomUUID()}`;
  simulatedSessions.set(sessionId, { id: sessionId, paymentId, studentId, amount, description, status: 'open', reference: null });
  return { sessionId, checkoutUrl: `/payment-gateway/${sessionId}` };
};

// Returns { status: 'open' | 'paid' | 'failed' | 'expired', reference }
export const getCheckoutSession = async (sessionId) => {
  if (isStripeEnabled()) {
    const session = await stripe('GET', `/checkout/sessions/${encodeURIComponent(sessionId)}`);
    return { status: stripeStatus(session), reference: session.payment_intent ?? session.id };
  }
  const session = simulatedSessions.get(sessionId);
  return session ? { status: session.status, reference: session.reference } : { status: 'expired', reference: null };
};

// Closes an unfinished checkout so it can no longer be paid. A finished one is left as it is.
export const expireCheckoutSession = async (sessionId) => {
  if (isStripeEnabled()) {
    const session = await stripe('GET', `/checkout/sessions/${encodeURIComponent(sessionId)}`);
    if (session.status === 'open') await stripe('POST', `/checkout/sessions/${encodeURIComponent(sessionId)}/expire`, {});
    return;
  }
  const session = simulatedSessions.get(sessionId);
  if (session?.status === 'open') session.status = 'expired';
};

// Simulated gateway only: the sandbox page shows the session and the student pays, declines or cancels it
export const getSimulatedSession = (sessionId) => {
  const session = simulatedSessions.get(sessionId);
  return session ? { ...session } : null;
};

const SIMULATED_OUTCOMES = { pay: 'paid', decline: 'failed', cancel: 'expired' };

export const completeSimulatedSession = (sessionId, action) => {
  const session = simulatedSessions.get(sessionId);
  if (!session || session.status !== 'open' || !SIMULATED_OUTCOMES[action]) return null;
  session.status = SIMULATED_OUTCOMES[action];
  if (session.status === 'paid') session.reference = `SIM-${randomUUID().slice(0, 8).toUpperCase()}`;
  return { ...session };
};
