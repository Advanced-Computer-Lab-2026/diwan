import AppError from '../utils/app-error.js';

// Use after requireAuth, e.g. router.get('/', requireAuth, requireRole(ROLES.ADMIN), handler).
export default function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) throw new AppError(401, 'Please log in to continue.');
    if (!allowedRoles.includes(req.user.role)) {
      throw new AppError(403, 'You do not have permission to perform this action.');
    }
    next();
  };
}
