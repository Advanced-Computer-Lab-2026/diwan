import test from 'node:test';
import assert from 'node:assert/strict';
import {
  completeSimulatedSession, createCheckoutSession, expireCheckoutSession, getCheckoutSession, getSimulatedSession, isStripeEnabled,
} from './payment-gateway.js';

delete process.env.STRIPE_SECRET_KEY;
const start = () => createCheckoutSession({ paymentId: 'p1', studentId: 's1', amount: 1600, description: 'Extra hours', successUrl: '/ok', cancelUrl: '/no' });

test('without a Stripe key the simulated gateway is used', async () => {
  assert.equal(isStripeEnabled(), false);
  const { sessionId, checkoutUrl } = await start();
  assert.match(sessionId, /^sim_/);
  assert.equal(checkoutUrl, `/payment-gateway/${sessionId}`);
  assert.deepEqual(await getCheckoutSession(sessionId), { status: 'open', reference: null });
  assert.equal(getSimulatedSession(sessionId).amount, 1600);
});

test('paying gives a reference; a finished session cannot change again', async () => {
  const { sessionId } = await start();
  const paid = completeSimulatedSession(sessionId, 'pay');
  assert.equal(paid.status, 'paid');
  assert.match(paid.reference, /^SIM-[0-9A-F]{8}$/);
  assert.equal(completeSimulatedSession(sessionId, 'decline'), null);
  await expireCheckoutSession(sessionId);
  assert.equal((await getCheckoutSession(sessionId)).status, 'paid');
});

test('declining fails the session and cancelling or expiring closes it', async () => {
  const declined = await start();
  assert.equal(completeSimulatedSession(declined.sessionId, 'decline').status, 'failed');
  const cancelled = await start();
  assert.equal(completeSimulatedSession(cancelled.sessionId, 'cancel').status, 'expired');
  const abandoned = await start();
  await expireCheckoutSession(abandoned.sessionId);
  assert.equal((await getCheckoutSession(abandoned.sessionId)).status, 'expired');
  assert.equal(completeSimulatedSession(abandoned.sessionId, 'pay'), null);
});

test('an unknown session reads as expired', async () => {
  assert.deepEqual(await getCheckoutSession('sim_missing'), { status: 'expired', reference: null });
  assert.equal(getSimulatedSession('sim_missing'), null);
  assert.equal(completeSimulatedSession('sim_missing', 'pay'), null);
});
