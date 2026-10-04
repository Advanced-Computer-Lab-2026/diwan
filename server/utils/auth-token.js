import jwt from 'jsonwebtoken';
import env from '../config/env.js';

export const AUTH_COOKIE_NAME = 'diwan_token';
export const SESSION_TTL_MS = env.SESSION_TTL_HOURS * 60 * 60 * 1000;

// The token carries the session id so that logout and deactivation can revoke it.
export function signAuthToken({ userId, sessionId }) {
  return jwt.sign({ sid: String(sessionId) }, env.JWT_SECRET, {
    subject: String(userId),
    expiresIn: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export function verifyAuthToken(token) {
  return jwt.verify(token, env.JWT_SECRET);
}

function baseCookieOptions() {
  return { httpOnly: true, secure: env.isProduction, sameSite: 'lax', path: '/' };
}

export function authCookieOptions() {
  return { ...baseCookieOptions(), maxAge: SESSION_TTL_MS };
}

// clearCookie must use the same options as when the cookie was set (minus maxAge).
export function clearAuthCookieOptions() {
  return baseCookieOptions();
}

// Browsers send the httpOnly cookie; Postman and scripts may use a Bearer header instead.
export function readAuthToken(req) {
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
  if (cookieToken) return cookieToken;

  const header = req.get('authorization');
  if (header?.startsWith('Bearer ')) return header.slice('Bearer '.length).trim();

  return null;
}
