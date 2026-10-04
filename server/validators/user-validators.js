import { z } from 'zod';
import { ROLES } from '../config/constants.js';

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

export const listUsersSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  role: z.enum(['all', ...Object.values(ROLES)]).default('all'),
  status: z.enum(['all', 'active', 'inactive']).default('all'),
});

export const userIdParamsSchema = z.object({
  userId: z.string().regex(OBJECT_ID_PATTERN, 'Invalid user ID.'),
});

export const accountStatusBodySchema = z.object({
  isActive: z.boolean({ error: 'isActive must be true or false.' }),
});
