import { z } from 'zod';
import { MAJORS, ADVISING_REASONS, STUDENT_ID_PATTERN } from '../config/constants.js';

const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const listStudentsQuerySchema = z.object({
  ...pagination,
  q: z.string().trim().max(100).optional(),
  advisor: z.string().refine(val => val === 'me' || /^[0-9a-fA-F]{24}$/.test(val), {
    message: 'Advisor must be "me" or a valid User ID',
  }).optional(),
  major: z.enum(MAJORS).optional(),
  advisingReason: z.enum(Object.values(ADVISING_REASONS)).optional(),
  status: z.string().optional(),
  requestType: z.string().optional(),
});

export const studentIdParamsSchema = z.object({
  studentId: z.string().trim().regex(STUDENT_ID_PATTERN, 'Invalid student ID format'),
});
