import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/user.js';
import '../models/admin.js';
import Advisor from '../models/advisor.js';
import '../models/coordinator.js';
import '../models/student.js';
import sendEmail from '../utils/send-email.js';
import { workflowStatusFor } from '../utils/student-directory.js';

const GUC_EMAIL = /^[^\s@]+@(student\.)?guc\.edu\.eg$/;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;

const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};

const normalizeEmail = (email) => (typeof email === 'string' ? email.trim().toLowerCase() : '');

// Never send the password hash or reset code back to the client
const toSafeUser = (user) => {
  const { passwordHash, resetOtp, resetOtpExpiry, ...safe } = user.toJSON();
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

    if (!GUC_EMAIL.test(email) || typeof password !== 'string' || !password) {
      return res.status(400).json({ message: 'Enter your GUC email and password' });
    }

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }
    if (!user.isActive) {
      return res.status(403).json({ message: 'Your account is deactivated' });
    }

    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '1d' });
    res.cookie('token', token, { ...cookieOptions, maxAge: ONE_DAY_MS });
    res.status(200).json({ message: 'Logged in', user: toSafeUser(user) });
  } catch (error) {
    res.status(500).json({ message: error.message });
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
    if (!GUC_EMAIL.test(email)) {
      return res.status(400).json({ message: 'Enter your GUC email' });
    }

    const user = await User.findOne({ email, isActive: true });
    if (user) {
      const otp = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
      // Stored hashed, never in plain text
      await User.updateOne(
        { _id: user._id },
        { resetOtp: await bcrypt.hash(otp, 10), resetOtpExpiry: new Date(Date.now() + OTP_TTL_MS) }
      );

      try {
        await sendEmail({
          to: user.email,
          subject: 'Your Diwan password reset code',
          text: `Hello ${user.fullName},\n\nYour password reset code is: ${otp}\n\nIt expires in 10 minutes and can be used once. If you did not request it, ignore this email.`,
        });
      } catch (error) {
        await User.updateOne({ _id: user._id }, { $unset: { resetOtp: 1, resetOtpExpiry: 1 } });
        return res.status(500).json({ message: 'Could not send the email. Please try again' });
      }
    }

    // Same answer whether or not the account exists, so emails cannot be guessed
    res.status(200).json({ message: 'If this email belongs to an active account, a reset code has been sent to it' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// POST /api/auth/reset-password (Req 2): checks the code and sets the new password
export const resetPassword = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const { otp, newPassword } = req.body ?? {};

    if (!GUC_EMAIL.test(email) || typeof otp !== 'string' || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({ message: 'Enter your GUC email and the 6-digit code' });
    }
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ message: 'The new password must be at least 8 characters' });
    }

    const user = await User.findOne({ email, isActive: true }).select('+resetOtp +resetOtpExpiry');
    const codeIsValid =
      user?.resetOtp && user.resetOtpExpiry > new Date() && (await bcrypt.compare(otp, user.resetOtp));
    if (!codeIsValid) {
      return res.status(400).json({ message: 'The code is invalid or has expired' });
    }

    // Clearing the code makes it single-use
    await User.updateOne(
      { _id: user._id },
      { passwordHash: await bcrypt.hash(newPassword, 10), $unset: { resetOtp: 1, resetOtpExpiry: 1 } }
    );
    res.status(200).json({ message: 'Password reset. You can now log in with your new password' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
