import { request } from './api.js';

// Req 89: the logged-in advising student's balance and transaction history
export function getMyWallet(_user, options) {
  return request('/wallet', options);
}
