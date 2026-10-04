import AppError from './app-error.js';

// For "users may view only their own X" rules: allows the owner, or any of the given roles.
//   assertSelfOrRole(req.user, studentUserId, ROLES.ADVISOR, ROLES.COORDINATOR);
export function assertSelfOrRole(user, targetUserId, ...allowedRoles) {
  if (String(user._id) === String(targetUserId)) return;
  if (allowedRoles.includes(user.role)) return;
  throw new AppError(403, 'You do not have permission to view this record.');
}
