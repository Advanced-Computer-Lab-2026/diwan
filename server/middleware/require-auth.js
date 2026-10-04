import User from '../models/user-model.js';
import Session from '../models/session-model.js';
import AppError from '../utils/app-error.js';
import { readAuthToken, verifyAuthToken } from '../utils/auth-token.js';

const sessionExpired = () =>
  new AppError(401, 'Your session has expired. Please log in again.', { code: 'SESSION_EXPIRED' });

// Attaches the logged-in user to req.user and their session to req.authSession.
// The user is reloaded on every request so deactivation takes effect immediately.
export default async function requireAuth(req, res, next) {
  const token = readAuthToken(req);
  if (!token) throw new AppError(401, 'Please log in to continue.');

  let payload;
  try {
    payload = verifyAuthToken(token);
  } catch {
    throw sessionExpired();
  }

  const session = await Session.findOne({
    _id: payload.sid,
    user: payload.sub,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  });
  if (!session) throw sessionExpired();

  const user = await User.findById(payload.sub);
  if (!user) throw sessionExpired();
  if (!user.isActive) {
    throw new AppError(403, 'Your account has been deactivated.', { code: 'ACCOUNT_INACTIVE' });
  }

  req.user = user;
  req.authSession = session;
  next();
}
