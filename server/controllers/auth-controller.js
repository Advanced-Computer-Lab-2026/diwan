import bcrypt from 'bcryptjs';
import User from '../models/user.js';
import AppError from '../utils/app-error.js';
import { clearTokenCookie, setTokenCookie, signToken } from '../utils/auth-token.js';

function publicUser(user) {
  return { id: user._id, fullName: user.fullName, email: user.email, role: user.role, isActive: user.isActive };
}

// POST /api/auth/login — uses staging's users collection (passwordHash, discriminator role).
export async function login(req, res) {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password) {
    throw new AppError(400, 'Email and password are required.', { code: 'VALIDATION_ERROR' });
  }

  const user = await User.findOne({ email }).select('+passwordHash');
  const matches = user ? await bcrypt.compare(password, user.passwordHash) : false;
  if (!user || !matches) {
    throw new AppError(401, 'The email or password is incorrect.', { code: 'INVALID_CREDENTIALS' });
  }
  if (!user.isActive) throw new AppError(403, 'This account is inactive.', { code: 'ACCOUNT_INACTIVE' });

  setTokenCookie(res, signToken(user._id));
  res.json({ data: { user: publicUser(user) } });
}

export function logout(req, res) {
  clearTokenCookie(res);
  res.json({ data: { loggedOut: true } });
}

export function me(req, res) {
  res.json({ data: { user: publicUser(req.user) } });
}
