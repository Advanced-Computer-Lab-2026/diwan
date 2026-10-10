// Use after protect on advisor actions. An advisor removed from the advising system (req 12)
// keeps their account and can still log in, but can no longer act as an advisor.
// Other roles pass through, so this can sit next to authorize('advisor', 'coordinator').
const requireAdvisingMember = (req, res, next) => {
  if (req.user?.role === 'advisor' && !req.user.inAdvisingSystem) {
    return res.status(403).json({ message: 'You are not currently part of the advising system' });
  }
  next();
};

export default requireAdvisingMember;
