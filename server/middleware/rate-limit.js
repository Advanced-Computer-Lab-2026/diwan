import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import AppError from '../utils/app-error.js';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

// Limits are per IP *and* email, so on a shared network or laptop (e.g. during
// evaluation) one person's mistakes never lock out another account.
function ipAndEmailKey(req) {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  return `${ipKeyGenerator(req.ip)}:${email}`;
}

function limiter({ limit, message, skipSuccessfulRequests = false }) {
  return rateLimit({
    windowMs: FIFTEEN_MINUTES,
    limit,
    skipSuccessfulRequests,
    keyGenerator: ipAndEmailKey,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: () => {
      throw new AppError(429, message, { code: 'TOO_MANY_REQUESTS' });
    },
  });
}

// Only failed logins count, so normal use is never blocked.
export const loginLimiter = limiter({
  limit: 10,
  skipSuccessfulRequests: true,
  message: 'Too many failed login attempts. Please wait 15 minutes and try again.',
});

export const passwordResetRequestLimiter = limiter({
  limit: 5,
  message: 'Too many reset requests. Please wait 15 minutes and try again.',
});

export const passwordResetVerifyLimiter = limiter({
  limit: 15,
  skipSuccessfulRequests: true,
  message: 'Too many incorrect codes. Please wait 15 minutes and try again.',
});
