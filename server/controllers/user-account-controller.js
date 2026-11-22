import mongoose from 'mongoose';
import User from '../models/user.js';

const ROLES = ['all', 'admin', 'coordinator', 'advisor', 'student'];
const STATUSES = ['all', 'active', 'inactive'];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const toAccountSummary = (user) => ({
  id: user._id,
  fullName: user.fullName,
  email: user.email,
  role: user.role,
  isActive: user.isActive,
  studentId: user.studentId ?? null,
  studentType: user.studentType ?? null,
  updatedAt: user.updatedAt,
});

// GET /api/users?search=&role=&status=: every account, for the Administrator (req 10)
export const listUsers = async (req, res) => {
  try {
    const role = req.query.role ?? 'all';
    const status = req.query.status ?? 'all';
    if (!ROLES.includes(role) || !STATUSES.includes(status)) {
      return res.status(400).json({ message: `role must be one of ${ROLES.join(', ')}; status one of ${STATUSES.join(', ')}` });
    }

    const filter = {};
    if (role !== 'all') filter.role = role;
    if (status !== 'all') filter.isActive = status === 'active';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ fullName: pattern }, { email: pattern }, { studentId: pattern }];
    }

    const users = await User.find(filter).sort({ fullName: 1 });
    res.status(200).json({ users: users.map(toAccountSummary) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// PATCH /api/users/:userId/status { isActive }: activates or deactivates an account (req 10).
// Only isActive changes, so the user's academic, scheduling and audit history is kept.
// protect reloads the user on every request, so a deactivated user is locked out immediately.
export const updateAccountStatus = async (req, res) => {
  try {
    const { userId } = req.params;
    const isActive = req.body?.isActive;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ message: 'This link isn\'t valid.' });
    }
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ message: 'Choose Active or Deactivated.' });
    }
    if (req.user._id.equals(userId)) {
      return res.status(409).json({ message: 'You cannot change the status of your own account' });
    }

    const user = await User.findByIdAndUpdate(userId, { isActive }, { new: true });
    if (!user) {
      return res.status(404).json({ message: 'No account has this ID' });
    }

    res.status(200).json({
      message: `${user.fullName}'s account was ${isActive ? 'activated' : 'deactivated'}`,
      user: toAccountSummary(user),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
