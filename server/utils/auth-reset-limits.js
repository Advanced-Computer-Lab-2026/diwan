export const OTP_TTL_MS = 10 * 60 * 1000;
export const RESEND_COOLDOWN_MS = 60 * 1000;
export const MAX_OTP_ATTEMPTS = 5;
export const RESET_SOURCE_WINDOW_MS = 60 * 1000;
export const MAX_RESET_SOURCE_REQUESTS = 30;

const limits = new Map();
const sources = new Map();
const MAX_EMAILS = 5000;
const MAX_SOURCES = 5000;

// Use Express's vetted req.ip, not a caller-supplied forwarding header.
export const checkResetSource = (source) => {
  const now = Date.now();
  const key = source ?? 'unknown';
  let limit = sources.get(key);
  if (!limit || limit.expiresAt <= now) {
    sources.delete(key);
    if (sources.size >= MAX_SOURCES) {
      for (const [ip, entry] of sources) {
        if (entry.expiresAt <= now) sources.delete(ip);
      }
      // Source-cache saturation must not globally lock out fresh sources.
      if (sources.size >= MAX_SOURCES) sources.delete(sources.keys().next().value);
    }
    limit = { expiresAt: now + RESET_SOURCE_WINDOW_MS, requests: 0 };
    sources.set(key, limit);
  }
  if (limit.requests >= MAX_RESET_SOURCE_REQUESTS) return limit.expiresAt;
  limit.requests += 1;
  return 0;
};

// Isolated tests clear process-local counters, never database records.
export const clearResetLimits = () => {
  limits.clear();
  sources.clear();
};

// Unknown/inactive addresses receive the same limits without creating accounts.
// Entries expire lazily; a full cache rejects new keys rather than evicting limits.
export const getResetLimit = (email, renew = false) => {
  const now = Date.now();
  const existing = limits.get(email);
  if (!renew && existing?.expiresAt > now) return existing;
  limits.delete(email);
  if (limits.size >= MAX_EMAILS) {
    for (const [key, limit] of limits) {
      if (limit.expiresAt <= now) limits.delete(key);
    }
    if (limits.size >= MAX_EMAILS) return null;
  }
  const limit = { expiresAt: now + OTP_TTL_MS, cooldownUntil: 0, attempts: 0 };
  limits.set(email, limit);
  return limit;
};
