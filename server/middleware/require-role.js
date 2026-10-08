// Only lets the request through if the logged-in user has one of the given roles
export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Please log in' });
  }
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ message: 'You are not allowed to do this' });
  }
  next();
};