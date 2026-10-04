import crypto from 'node:crypto';
import env from '../config/env.js';
import User from '../models/user-model.js';
import Session from '../models/session-model.js';
import PasswordReset from '../models/password-reset-model.js';
import AppError from '../utils/app-error.js';
import sendEmail from '../utils/send-email.js';
import { passwordResetOtpEmail, passwordChangedEmail } from '../utils/email-templates.js';
import { AUTH_COOKIE_NAME, clearAuthCookieOptions } from '../utils/auth-token.js';

const MAX_CODE_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60 * 1000;
const STEP_TTL_MS = env.OTP_TTL_MINUTES * 60 * 1000;

const REQUEST_MESSAGE =
  'If an active account exists for this email, a 6-digit code has been sent to it. You can request a new code after 60 seconds.';

const invalidCode = () =>
  new AppError(400, 'The code is incorrect or has expired.', { code: 'INVALID_OTP' });

// Keyed with the server secret, so a leaked database alone cannot be used to brute-force codes.
const hashSecret = (value) => crypto.createHmac('sha256', env.JWT_SECRET).update(value).digest('hex');

function hashesMatch(a, b) {
  const bufferA = Buffer.from(a, 'hex');
  const bufferB = Buffer.from(b, 'hex');
  return bufferA.length === bufferB.length && crypto.timingSafeEqual(bufferA, bufferB);
}

// POST /api/auth/password-reset/request (Req 2)
// Always gives the same response, so it cannot be used to discover which emails exist.
export async function requestPasswordReset(req, res) {
  const { email } = req.validated.body;
  const user = await User.findOne({ email, isActive: true });

  if (user) {
    const recent = await PasswordReset.exists({
      user: user._id,
      createdAt: { $gt: new Date(Date.now() - RESEND_COOLDOWN_MS) },
    });

    if (!recent) {
      // A new code replaces any earlier one.
      await PasswordReset.deleteMany({ user: user._id });
      const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
      const reset = await PasswordReset.create({
        user: user._id,
        codeHash: hashSecret(code),
        expiresAt: new Date(Date.now() + STEP_TTL_MS),
      });

      try {
        await sendEmail({
          to: user.email,
          ...passwordResetOtpEmail({ fullName: user.fullName, code, minutes: env.OTP_TTL_MINUTES }),
        });
      } catch (error) {
        await PasswordReset.deleteOne({ _id: reset._id });
        console.error('Password reset email failed:', error.message);
        throw new AppError(503, 'We could not send the email right now. Please try again in a few minutes.', {
          code: 'EMAIL_FAILED',
        });
      }
    }
  }

  res.status(200).json({ data: { message: REQUEST_MESSAGE } });
}

// POST /api/auth/password-reset/verify (Req 2)
// Checks the code and returns a single-use reset token for the confirm step.
export async function verifyPasswordResetCode(req, res) {
  const { email, otp } = req.validated.body;
  const user = await User.findOne({ email, isActive: true });
  if (!user) throw invalidCode();

  // Counting the attempt atomically stops parallel guesses from exceeding the limit.
  const reset = await PasswordReset.findOneAndUpdate(
    {
      user: user._id,
      verifiedAt: null,
      usedAt: null,
      expiresAt: { $gt: new Date() },
      attempts: { $lt: MAX_CODE_ATTEMPTS },
    },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  );

  if (!reset) {
    const locked = await PasswordReset.exists({
      user: user._id,
      verifiedAt: null,
      expiresAt: { $gt: new Date() },
      attempts: { $gte: MAX_CODE_ATTEMPTS },
    });
    if (locked) {
      throw new AppError(400, 'Too many incorrect attempts. Please request a new code.', { code: 'OTP_LOCKED' });
    }
    throw invalidCode();
  }

  if (!hashesMatch(hashSecret(otp), reset.codeHash)) {
    const remaining = MAX_CODE_ATTEMPTS - reset.attempts;
    throw new AppError(
      400,
      remaining > 0
        ? `The code is incorrect. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`
        : 'Too many incorrect attempts. Please request a new code.',
      { code: remaining > 0 ? 'INVALID_OTP' : 'OTP_LOCKED' },
    );
  }

  const resetToken = crypto.randomBytes(32).toString('hex');
  reset.verifiedAt = new Date();
  reset.resetTokenHash = hashSecret(resetToken);
  reset.expiresAt = new Date(Date.now() + STEP_TTL_MS);
  await reset.save();

  res.status(200).json({ data: { resetToken, expiresInMinutes: env.OTP_TTL_MINUTES } });
}

// POST /api/auth/password-reset/confirm (Req 2)
// Sets the new password, then logs the user out everywhere.
export async function confirmPasswordReset(req, res) {
  const { resetToken, newPassword } = req.validated.body;
  const expired = () =>
    new AppError(400, 'This reset link has expired or was already used. Please request a new code.', {
      code: 'RESET_TOKEN_INVALID',
    });

  const resetFilter = {
    resetTokenHash: hashSecret(resetToken),
    verifiedAt: { $ne: null },
    usedAt: null,
    expiresAt: { $gt: new Date() },
  };

  const reset = await PasswordReset.findOne(resetFilter);
  if (!reset) throw expired();

  const user = await User.findById(reset.user).select('+password');
  if (!user || !user.isActive) throw expired();

  if (await user.comparePassword(newPassword)) {
    throw new AppError(400, 'Your new password must be different from your current password.', {
      code: 'SAME_PASSWORD',
    });
  }

  // Marking it used atomically means two simultaneous requests cannot both succeed.
  const claimed = await PasswordReset.findOneAndUpdate(
    { _id: reset._id, ...resetFilter },
    { usedAt: new Date() },
  );
  if (!claimed) throw expired();

  user.password = newPassword;
  await user.save();

  await Session.updateMany({ user: user._id, revokedAt: null }, { revokedAt: new Date() });
  await PasswordReset.deleteMany({ user: user._id });

  // The password is already changed, so a failed notification must not fail the request.
  sendEmail({ to: user.email, ...passwordChangedEmail({ fullName: user.fullName }) }).catch((error) =>
    console.error('Password changed email failed:', error.message),
  );

  res.clearCookie(AUTH_COOKIE_NAME, clearAuthCookieOptions());
  res.status(200).json({ data: { message: 'Your password has been reset. Please log in with your new password.' } });
}
