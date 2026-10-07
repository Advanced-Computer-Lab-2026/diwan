import User from '../models/user.js';
import AppError from '../utils/app-error.js';
import { readUserId, tokenFromRequest } from '../utils/auth-token.js';

// Reloads the user on every request, so deactivation takes effect immediately.
// The role comes from staging's discriminator key (`admin`, `student`, `advisor`, `coordinator`).
export default async function requireAuth(req, res, next) {
  const userId = readUserId(tokenFromRequest(req));
  if (!userId) {
    return next(new AppError(401, 'Please log in to continue.', { code: 'UNAUTHENTICATED' }));
  }

  const user = await User.findById(userId);
  if (!user) return next(new AppError(401, 'Please log in to continue.', { code: 'UNAUTHENTICATED' }));
  if (!user.isActive) {
    return next(new AppError(403, 'This account is inactive.', { code: 'ACCOUNT_INACTIVE' }));
  }

  req.user = user;
  return next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return next(new AppError(403, 'You do not have permission to perform this action.', { code: 'FORBIDDEN' }));
    }
    return next();
  };
}
