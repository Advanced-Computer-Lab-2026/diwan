import { request } from './api.js';

// The first argument is the logged-in user, because useResource passes it to every service
// function. It isn't used: the backend works out who you are itself.

// Req 97
export function getMyPayments(user, options) {
  return request('/payments/me', options);
}

// Req 94
export function getMyPayment(user, paymentId, options) {
  return request(`/payments/me/${encodeURIComponent(paymentId)}`, options);
}

// Req 90-93: body { requestId, settlementOption, method }. Returns { record, checkoutUrl }
export function createPayment(user, body) {
  return request('/payments/me', { method: 'POST', body });
}

// Req 91, 93: after returning from the gateway
export function confirmPayment(user, paymentId) {
  return request(`/payments/me/${encodeURIComponent(paymentId)}/confirm`, { method: 'PATCH' });
}

// Req 93
export function cancelPayment(user, paymentId) {
  return request(`/payments/me/${encodeURIComponent(paymentId)}/cancel`, { method: 'PATCH' });
}

// Req 91: the simulated sandbox gateway
export function getSimulatedGatewaySession(user, sessionId, options) {
  return request(`/payments/simulated-gateway/${encodeURIComponent(sessionId)}`, options);
}

// Req 91: action is 'pay', 'decline' or 'cancel'
export function updateSimulatedGatewaySession(user, sessionId, action) {
  return request(`/payments/simulated-gateway/${encodeURIComponent(sessionId)}`, { method: 'PATCH', body: { action } });
}
