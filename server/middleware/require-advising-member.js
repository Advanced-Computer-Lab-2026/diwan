import AppError from '../utils/app-error.js';
import { ROLES } from '../config/constants.js';

// Use after requireAuth on advisor actions. An advisor removed from the advising
// system (req 12) keeps their account but can no longer act as an advisor.
// Other roles pass through, so this can sit next to requireRole(ROLES.ADVISOR, ROLES.COORDINATOR).
export default function requireAdvisingMember(req, res, next) {
  if (req.user?.role === ROLES.ADVISOR && !req.user.isAdvisingMember) {
    throw new AppError(403, 'You are not currently part of the advising system.', {
      code: 'NOT_ADVISING_MEMBER',
    });
  }
  next();
}
