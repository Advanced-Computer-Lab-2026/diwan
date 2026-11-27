import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/user.js';
import '../models/admin.js';
import Advisor from '../models/advisor.js';
import '../models/coordinator.js';
import '../models/student.js';
import sendEmail from '../utils/send-email.js';
import { checkResetSource, getResetLimit, MAX_OTP_ATTEMPTS, OTP_TTL_MS, RESEND_COOLDOWN_MS } from '../utils/auth-reset-limits.js';
import { workflowStatusFor } from '../utils/student-directory.js';

const GUC_EMAIL = /^[^\s@]+@(student\.)?guc\.edu\.eg$/;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
// Resource limits, not a new password complexity policy.
const MAX_PASSWORD_LENGTH = 1024;
const dummyOtpHash = bcrypt.hash('000000', 10);
const INVALID_CODE_MESSAGE = 'The code is invalid or has expired';
const RESET_REQUEST_MESSAGE = 'If this email belongs to an active account, a reset code has been sent to it';

const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};

const normalizeEmail = (email) => (typeof email === 'string' && email.length <= 254 ? email.trim().toLowerCase() : '');
const isBodyObject = (body) => body !== null && typeof body === 'object' && !Array.isArray(body);
const rateLimited = (res, message, until) => {
  const retryAfterSeconds = Math.max(1, Math.ceil((until - Date.now()) / 1000));
  return res.set('Retry-After', String(retryAfterSeconds)).status(429).json({ message, retryAfterSeconds });
};
const invalidCode = (res, limit) => {
  if (!limit) return rateLimited(res, 'Please try again later', Date.now() + RESEND_COOLDOWN_MS);
  limit.attempts = Math.min(MAX_OTP_ATTEMPTS, limit.attempts + 1);
  if (limit.attempts >= MAX_OTP_ATTEMPTS) {
    return rateLimited(res, 'Too many incorrect attempts. Request a new code or try again later', limit.expiresAt);
  }
  return res.status(400).json({ message: INVALID_CODE_MESSAGE });
};

// Never send the password hash or reset code back to the client
const toSafeUser = (user) => {
  const { passwordHash, resetOtp, resetOtpExpiry, resetOtpSentAt, resetOtpAttempts, tokenVersion, ...safe } = user.toJSON();
  return safe;
};

// An allowlist keeps role-specific private fields out of the session response.
export const getMe = async (req, res) => {
  const user = req.user;
  const advisorId = user.role === 'student' && user.advisorId ? String(user.advisorId) : null;
  let advisor = null;
  let workflowStatus = null;
  try {
    if (advisorId) advisor = await Advisor.findById(advisorId).select('_id fullName email').lean();
    if (user.role === 'student') workflowStatus = await workflowStatusFor(user._id);
  } catch {
    return res.status(500).json({ message: 'Could not load profile' });
  }
  res.status(200).json({
    user: {
      id: user.id,
      _id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      ...(user.role === 'student' ? {
        studentId: user.studentId,
        studentType: user.studentType,
        major: user.major ?? null,
        currentSemester: user.currentSemester,
        gpa: user.gpa ?? null,
        advisorId,
        advisor: advisor ? { id: String(advisor._id), fullName: advisor.fullName, email: advisor.email } : null,
        advisorRemoved: Boolean(user.advisorRemovedAt),
        academicStanding: user.gpa == null ? 'Not available' : user.gpa >= 3.7 ? 'Probation' : 'Good',
        workflowStatus,
      } : {}),
    },
  });
};

// POST /api/auth/login (Req 1)
export const login = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;

    if (!isBodyObject(req.body) || !GUC_EMAIL.test(email) || typeof password !== 'string'
      || !password || password.length > MAX_PASSWORD_LENGTH) {
      return res.status(400).json({ message: 'Enter your GUC email and password' });
    }

    const user = await User.findOne({ email }).select('+passwordHash +tokenVersion');
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }
    if (!user.isActive) {
      return res.status(403).json({ message: 'Your account is deactivated' });
    }

    const token = jwt.sign({ id: user._id, tokenVersion: user.tokenVersion ?? 0 }, process.env.JWT_SECRET, { expiresIn: '1d' });
    res.cookie('token', token, { ...cookieOptions, maxAge: ONE_DAY_MS });
    res.status(200).json({ message: 'Logged in', user: toSafeUser(user) });
  } catch {
    res.status(500).json({ message: 'Could not log in. Please try again' });
  }
};

// POST /api/auth/logout (Req 3)
export const logout = (req, res) => {
  res.clearCookie('token', cookieOptions);
  res.status(200).json({ message: 'Logged out' });
};

// POST /api/auth/forgot-password (Req 2): emails a one-time 6-digit code
export const forgotPassword = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    if (!isBodyObject(req.body) || !GUC_EMAIL.test(email)) {
      return res.status(400).json({ message: 'Enter your GUC email' });
    }

    const sourceRetryAt = checkResetSource(req.ip);
    if (sourceRetryAt) return rateLimited(res, 'Please try again later', sourceRetryAt);
    const limit = getResetLimit(email);
    if (!limit || limit.cooldownUntil > Date.now()) {
      return rateLimited(res, 'Please wait before requesting another code', limit?.cooldownUntil ?? Date.now() + RESEND_COOLDOWN_MS);
    }
    // Reserve synchronously before any await, including for unknown addresses.
    limit.cooldownUntil = Date.now() + RESEND_COOLDOWN_MS;
    const otp = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    const resetOtp = await bcrypt.hash(otp, 10);
    const now = Date.now();
    const user = await User.findOneAndUpdate(
      {
        email, isActive: true,
        $or: [{ resetOtpSentAt: { $lte: new Date(now - RESEND_COOLDOWN_MS) } }, { resetOtpSentAt: { $exists: false } }],
      },
      { $set: { resetOtp, resetOtpExpiry: new Date(now + OTP_TTL_MS), resetOtpSentAt: new Date(now), resetOtpAttempts: 0 } },
      { returnDocument: 'after' }
    ).select('_id email fullName');
    if (!user) {
      // The database also enforces the cooldown across concurrent API workers.
      const current = await User.findOne({ email, isActive: true }).select('+resetOtpSentAt');
      if (current?.resetOtpSentAt?.getTime() > now - RESEND_COOLDOWN_MS) {
        limit.cooldownUntil = current.resetOtpSentAt.getTime() + RESEND_COOLDOWN_MS;
        return rateLimited(res, 'Please wait before requesting another code', limit.cooldownUntil);
      }
    }
    // Replace the local generation too, so in-flight old failures cannot lock it.
    const issuedLimit = getResetLimit(email, true);
    issuedLimit.cooldownUntil = now + RESEND_COOLDOWN_MS;
    issuedLimit.expiresAt = now + OTP_TTL_MS;
    if (user) {
      try {
        // Console delivery is only a local fallback, never a production secret log.
        if (process.env.NODE_ENV === 'production' && !process.env.SMTP_HOST) throw new Error('Email delivery unavailable');
        await sendEmail({
          to: user.email,
          subject: 'Your Diwan password reset code',
          text: `Hello ${user.fullName},\n\nYour password reset code is: ${otp}\n\nIt expires in 10 minutes and can be used once. If you did not request it, ignore this email.`,
        });
      } catch {
        // A delayed delivery failure must not erase a newer generation of the code.
        await User.updateOne(
          { _id: user._id, resetOtp },
          { $unset: { resetOtp: 1, resetOtpExpiry: 1, resetOtpAttempts: 1 } }
        );
      }
    }

    // Same answer whether or not the account exists, so emails cannot be guessed
    res.status(200).json({ message: RESET_REQUEST_MESSAGE, cooldownSeconds: 60 });
  } catch {
    res.status(500).json({ message: 'Could not request a reset code. Please try again' });
  }
};

// POST /api/auth/reset-password (Req 2): checks the code and sets the new password
export const resetPassword = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const { otp, newPassword } = req.body ?? {};

    if (!isBodyObject(req.body) || !GUC_EMAIL.test(email) || typeof otp !== 'string' || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({ message: 'Enter your GUC email and the 6-digit code' });
    }
    if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > MAX_PASSWORD_LENGTH) {
      return res.status(400).json({ message: 'The new password must be between 8 and 1024 characters' });
    }

    const sourceRetryAt = checkResetSource(req.ip);
    if (sourceRetryAt) return rateLimited(res, 'Please try again later', sourceRetryAt);
    const user = await User.findOne({ email, isActive: true }).select('+resetOtp +resetOtpExpiry +resetOtpAttempts');
    const hasLiveCode = user?.resetOtp && user.resetOtpExpiry > new Date();
    // A persisted code's eligibility and attempt cap do not depend on cache space.
    const limit = getResetLimit(email);
    if (hasLiveCode && user.resetOtpAttempts >= MAX_OTP_ATTEMPTS) {
      if (!limit) return invalidCode(res, limit);
      return rateLimited(res, 'Too many incorrect attempts. Request a new code or try again later', user.resetOtpExpiry.getTime());
    }
    if (!hasLiveCode && (!limit || limit.attempts >= MAX_OTP_ATTEMPTS)) return invalidCode(res, limit);
    const matches = await bcrypt.compare(otp, user?.resetOtp ?? await dummyOtpHash);
    if (!hasLiveCode) return invalidCode(res, limit);

    const currentCode = {
      _id: user._id, isActive: true, resetOtp: user.resetOtp, resetOtpExpiry: { $gt: new Date() },
      $or: [{ resetOtpAttempts: { $lt: MAX_OTP_ATTEMPTS } }, { resetOtpAttempts: { $exists: false } }],
    };
    if (!matches) {
      const attempted = await User.findOneAndUpdate(
        currentCode, { $inc: { resetOtpAttempts: 1 } }, { returnDocument: 'after' }
      ).select('+resetOtpAttempts');
      if (attempted) {
        if (!limit) return invalidCode(res, limit);
        limit.attempts = Math.max(limit.attempts, attempted.resetOtpAttempts);
        limit.expiresAt = user.resetOtpExpiry.getTime();
        if (attempted.resetOtpAttempts >= MAX_OTP_ATTEMPTS) {
          return rateLimited(res, 'Too many incorrect attempts. Request a new code or try again later', limit.expiresAt);
        }
        return res.status(400).json({ message: INVALID_CODE_MESSAGE });
      }
    } else {
      const passwordHash = await bcrypt.hash(newPassword, 10);
      // Recheck expiry after hashing; consumption, password change and revocation are one write.
      currentCode.resetOtpExpiry = { $gt: new Date() };
      const consumed = await User.updateOne(currentCode, {
        $set: { passwordHash }, $inc: { tokenVersion: 1 },
        $unset: { resetOtp: 1, resetOtpExpiry: 1, resetOtpAttempts: 1 },
      });
      if (consumed.modifiedCount === 1) {
        res.clearCookie('token', cookieOptions);
        return res.status(200).json({ message: 'Password reset. You can now log in with your new password' });
      }
    }

    // A stale request cannot increment attempts or consume a replacement code.
    if (!limit) return invalidCode(res, limit);
    const locked = await User.exists({
      _id: user._id, isActive: true, resetOtp: user.resetOtp,
      resetOtpExpiry: { $gt: new Date() }, resetOtpAttempts: { $gte: MAX_OTP_ATTEMPTS },
    });
    if (locked) {
      return rateLimited(res, 'Too many incorrect attempts. Request a new code or try again later', user.resetOtpExpiry.getTime());
    }
    return res.status(400).json({ message: INVALID_CODE_MESSAGE });
  } catch {
    res.status(500).json({ message: 'Could not reset your password. Please try again' });
  }
};
