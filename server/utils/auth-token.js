import crypto from 'crypto';

// Staging does not depend on a JWT library, so the login token is a signed payload
// built with Node's own crypto. Set JWT_SECRET in server/.env before sharing a deployment.
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// Read at call time. Importing this file happens before dotenv.config() in server.js.
const secret = () => process.env.JWT_SECRET || 'diwan-dev-token-secret-change-me';
export const TOKEN_COOKIE = 'diwan_token';

export function signToken(userId) {
  const payload = Buffer.from(JSON.stringify({ sub: String(userId), exp: Date.now() + WEEK_MS })).toString('base64url');
  const signature = crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

export function readUserId(token) {
  const [payload, signature] = String(token || '').split('.');
  if (!payload || !signature) return null;
  const expected = crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
  const given = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  if (given.length !== wanted.length || !crypto.timingSafeEqual(given, wanted)) return null;
  try {
    const { sub, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (!sub || typeof exp !== 'number' || exp < Date.now()) return null;
    return sub;
  } catch {
    return null;
  }
}

export function tokenFromRequest(req) {
  const header = req.get('authorization') || '';
  if (header.startsWith('Bearer ')) return header.slice(7);
  const cookies = Object.fromEntries(
    String(req.headers.cookie || '')
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const index = part.indexOf('=');
        return [decodeURIComponent(part.slice(0, index)), decodeURIComponent(part.slice(index + 1))];
      }),
  );
  return cookies[TOKEN_COOKIE] || null;
}

export function setTokenCookie(res, token) {
  res.cookie(TOKEN_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: WEEK_MS,
    path: '/',
  });
}

export function clearTokenCookie(res) {
  res.clearCookie(TOKEN_COOKIE, { path: '/' });
}
