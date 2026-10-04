import bcrypt from 'bcryptjs';
import User from '../models/user-model.js';
import Session from '../models/session-model.js';
import AppError from '../utils/app-error.js';
import {
  AUTH_COOKIE_NAME,
  SESSION_TTL_MS,
  signAuthToken,
  verifyAuthToken,
  readAuthToken,
  authCookieOptions,
  clearAuthCookieOptions,
} from '../utils/auth-token.js';

// Compared against when the email is unknown, so a wrong email and a wrong
// password take the same time and cannot be told apart.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('diwan-timing-safe-placeholder', 10);

// POST /api/auth/login (Req 1)
export async function login(req, res) {
  const { email, password } = req.validated.body;

  const user = await User.findOne({ email }).select('+password');
  const passwordMatches = user
    ? await user.comparePassword(password)
    : await bcrypt.compare(password, DUMMY_PASSWORD_HASH);

  if (!user || !passwordMatches) {
    throw new AppError(401, 'Invalid email or password.', { code: 'INVALID_CREDENTIALS' });
  }

  // Checked only after the password, so it does not reveal which accounts exist.
  if (!user.isActive) {
    throw new AppError(403, 'Your account has been deactivated. Please contact the administration.', {
      code: 'ACCOUNT_INACTIVE',
    });
  }

  const session = await Session.create({
    user: user._id,
    expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    userAgent: req.get('user-agent'),
    ipAddress: req.ip,
  });

  res.cookie(AUTH_COOKIE_NAME, signAuthToken({ userId: user._id, sessionId: session._id }), authCookieOptions());
  res.status(200).json({ data: { user } });
}

// POST /api/auth/logout (Req 3)
// Always succeeds, so a client whose session already expired can still log out cleanly.
export async function logout(req, res) {
  const token = readAuthToken(req);

  let payload = null;
  if (token) {
    try {
      payload = verifyAuthToken(token);
    } catch {
      payload = null;
    }
  }

  if (payload) {
    await Session.updateOne(
      { _id: payload.sid, user: payload.sub, revokedAt: null },
      { revokedAt: new Date() },
    );
  }

  res.clearCookie(AUTH_COOKIE_NAME, clearAuthCookieOptions());
  res.status(200).json({ data: { message: 'You have been logged out.' } });
}

// GET /api/auth/me
export function getCurrentUser(req, res) {
  res.status(200).json({ data: { user: req.user } });
}
