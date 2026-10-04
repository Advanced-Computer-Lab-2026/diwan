import { z } from 'zod';
import { STAFF_EMAIL_PATTERN, STUDENT_EMAIL_PATTERN } from '../config/constants.js';

const gucEmail = z
  .string({ error: 'Email is required' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Enter a valid email address' }))
  .refine((email) => STAFF_EMAIL_PATTERN.test(email) || STUDENT_EMAIL_PATTERN.test(email), {
    error: 'Use your GUC email (@guc.edu.eg or @student.guc.edu.eg)',
  });

const newPassword = z
  .string({ error: 'New password is required' })
  .min(8, { error: 'Password must be at least 8 characters' })
  .max(128, { error: 'Password is too long' })
  .regex(/[A-Za-z]/, { error: 'Password must contain a letter' })
  .regex(/\d/, { error: 'Password must contain a number' });

export const passwordResetRequestSchema = z.object({ email: gucEmail });

export const passwordResetVerifySchema = z.object({
  email: gucEmail,
  otp: z.string({ error: 'Code is required' }).trim().regex(/^\d{6}$/, { error: 'The code is 6 digits' }),
});

export const passwordResetConfirmSchema = z.object({
  resetToken: z.string({ error: 'Reset token is required' }).regex(/^[a-f0-9]{64}$/, { error: 'Invalid reset token' }),
  newPassword,
});

export const loginSchema = z.object({
  email: gucEmail,
  password: z
    .string({ error: 'Password is required' })
    .min(1, { error: 'Password is required' })
    .max(128, { error: 'Password is too long' }),
});
