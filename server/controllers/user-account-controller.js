import User from '../models/user-model.js';
import Session from '../models/session-model.js';
import AppError from '../utils/app-error.js';

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function toAccountSummary(user) {
  return {
    id: user._id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    studentId: user.student?.studentId ?? null,
    studentType: user.student?.studentType ?? null,
    updatedAt: user.updatedAt,
  };
}

// GET /api/users - every account, for the Administrator to activate or deactivate (req 10).
export async function listUsers(req, res) {
  const { page, limit, search, role, status } = req.validated.query;
  const filter = {};

  if (role !== 'all') filter.role = role;
  if (status !== 'all') filter.isActive = status === 'active';
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ fullName: pattern }, { email: pattern }, { 'student.studentId': pattern }];
  }

  const [users, total] = await Promise.all([
    User.find(filter)
      .sort({ fullName: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    User.countDocuments(filter),
  ]);

  res.json({ data: users.map(toAccountSummary), page, limit, total });
}

// PATCH /api/users/:userId/status - activates or deactivates an account (req 10).
// Only isActive changes, so the user's academic, scheduling and audit history is kept.
export async function updateAccountStatus(req, res) {
  const { userId } = req.validated.params;
  const { isActive } = req.validated.body;

  if (String(req.user._id) === userId) {
    throw new AppError(409, 'You cannot change the status of your own account.', { code: 'OWN_ACCOUNT' });
  }

  const user = await User.findById(userId);
  if (!user) throw new AppError(404, 'No account has this ID.', { code: 'USER_NOT_FOUND' });

  if (user.isActive !== isActive) {
    user.isActive = isActive;
    await user.save();
  }

  // requireAuth already rejects inactive users; revoking also ends their open sessions right away.
  if (!isActive) {
    await Session.updateMany({ user: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
  }

  res.json({ data: toAccountSummary(user) });
}
