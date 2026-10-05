import { z } from 'zod';
import { SEASONS, ACADEMIC_YEAR_PATTERN } from '../config/constants.js';

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

// Dates arrive as "YYYY-MM-DD" (what <input type="date"> sends, or "" when left empty).
// Their order is checked by the model.
const termDate = (label) =>
  z.iso.date({
    error: (issue) =>
      issue.input === undefined || issue.input === '' ? `${label} is required.` : `${label} must be a valid date.`,
  });

const termFields = {
  academicYear: z
    .string({ error: 'Academic year is required.' })
    .trim()
    .regex(ACADEMIC_YEAR_PATTERN, 'Academic years look like 2026/2027.')
    .refine(
      (value) => Number(value.slice(5)) === Number(value.slice(0, 4)) + 1,
      'The second year must directly follow the first, e.g. 2026/2027.',
    ),
  season: z.enum(SEASONS, { error: 'Season must be Winter, Spring or Summer.' }),
  startDate: termDate('Term start date'),
  endDate: termDate('Term end date'),
  teachingStartDate: termDate('Teaching start date'),
  teachingEndDate: termDate('Teaching end date'),
  advisingDeadline: termDate('Advising deadline'),
  swapDeadline: termDate('Swap deadline'),
};

export const listTermsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const termIdParamsSchema = z.object({
  termId: z.string().regex(OBJECT_ID_PATTERN, 'Invalid term ID.'),
});

// Unknown keys (e.g. _id, createdAt) are dropped, so only these fields can ever be written.
export const createTermSchema = z.object(termFields);

export const updateTermSchema = z
  .object(termFields)
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Send at least one field to update.');
