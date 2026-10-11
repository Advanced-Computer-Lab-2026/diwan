import jwt from 'jsonwebtoken';
import User from '../models/user.js';
// Registering the role models lets User.findById return the full Admin/Advisor/... document
import '../models/admin.js';
import '../models/advisor.js';
import '../models/coordinator.js';
import '../models/student.js';

// Only logged-in, active users get through. Sets req.user.
//   router.get('/', protect, authorize('admin'), handler);
export const protect = async (req, res, next) => {
  let claims;
  try {
    claims = jwt.verify(req.cookies?.token, process.env.JWT_SECRET);
    if (typeof claims.id !== 'string' || !/^[a-f\d]{24}$/i.test(claims.id)
      || (claims.tokenVersion !== undefined
        && (!Number.isSafeInteger(claims.tokenVersion) || claims.tokenVersion < 0))) {
      return res.status(401).json({ message: 'Please log in to continue' });
    }
  } catch {
    return res.status(401).json({ message: 'Please log in to continue' });
  }

  try {
    const user = await User.findById(claims.id).select('+tokenVersion');
    // Checked on every request, so a deactivated account is locked out immediately (req 10)
    if (!user || !user.isActive) {
      return res.status(401).json({ message: 'Your account is not active. Please log in again' });
    }
    // Shipped tokens without a version work only until the first password reset.
    if ((claims.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
      return res.status(401).json({ message: 'Please log in again' });
    }
    req.user = user;
    next();
  } catch {
    res.status(500).json({ message: 'Could not authenticate your session' });
  }
};

// Use after protect. Roles: 'admin', 'coordinator', 'advisor', 'student'.
export const authorize =
  (...roles) =>
  (req, res, next) => {
    if (!roles.includes(req.user?.role)) {
      return res.status(403).json({ message: 'You do not have permission to perform this action' });
    }
    next();
  };
