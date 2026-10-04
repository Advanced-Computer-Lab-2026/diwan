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

export const loginSchema = z.object({
  email: gucEmail,
  password: z
    .string({ error: 'Password is required' })
    .min(1, { error: 'Password is required' })
    .max(128, { error: 'Password is too long' }),
});
