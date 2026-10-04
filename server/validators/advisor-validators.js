import { z } from 'zod';
import { STAFF_EMAIL_PATTERN, STUDENT_ID_PATTERN } from '../config/constants.js';

const advisorEmail = z
  .string({ error: 'Enter the advisor\'s GUC email.' })
  .trim()
  .toLowerCase()
  .regex(STAFF_EMAIL_PATTERN, 'Advisor emails must end in @guc.edu.eg.');

const studentId = z
  .string({ error: 'Enter the student ID.' })
  .trim()
  .regex(STUDENT_ID_PATTERN, 'Student IDs use the XX-XXXXX format, e.g. 64-12345.');

const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const listAdvisorsSchema = z.object(pagination);

export const advisorEmailQuerySchema = z.object({ email: advisorEmail });
export const advisorEmailBodySchema = z.object({ email: advisorEmail });
export const advisorEmailParamsSchema = z.object({ email: advisorEmail });

export const listAssignmentsSchema = z.object({
  ...pagination,
  search: z.string().trim().max(100).optional(),
  status: z.enum(['all', 'assigned', 'unassigned']).default('all'),
});

export const studentIdParamsSchema = z.object({ studentId });
export const assignAdvisorBodySchema = z.object({ advisorEmail });
