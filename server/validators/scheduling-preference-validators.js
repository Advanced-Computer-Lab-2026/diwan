import { z } from 'zod';
import { PREFERENCE_DAYS, PREFERENCE_KINDS, STUDENT_ID_PATTERN } from '../config/constants.js';

const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const dayKinds = new Set(['preferred_day', 'avoided_day', 'day_off']);
const timeKinds = new Set(['preferred_time', 'avoided_time']);

const preferenceEntry = z.object({
  kind: z.enum(PREFERENCE_KINDS),
  day: z.enum(PREFERENCE_DAYS).optional(),
  startTime: z.string().regex(timePattern, 'Time must use HH:MM format.').optional(),
  endTime: z.string().regex(timePattern, 'Time must use HH:MM format.').optional(),
  group: z.string().trim().max(50).optional(),
}).superRefine((entry, context) => {
  if (dayKinds.has(entry.kind) && !entry.day) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['day'], message: 'Day is required for this preference.' });
  }

  if (timeKinds.has(entry.kind)) {
    if (!entry.startTime) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['startTime'], message: 'Start time is required for this preference.' });
    }
    if (!entry.endTime) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['endTime'], message: 'End time is required for this preference.' });
    }
    if (entry.startTime && entry.endTime && entry.startTime >= entry.endTime) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['endTime'], message: 'End time must be after start time.' });
    }
  }

  if (entry.kind === 'preferred_group' && !entry.group) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['group'], message: 'Group is required for this preference.' });
  }
});

export const schedulingPreferenceBodySchema = z.object({
  entries: z.array(preferenceEntry).max(20, 'You can submit at most 20 preferences.'),
  note: z.string().trim().max(500, 'The note cannot exceed 500 characters.').optional(),
});

export const studentIdParamsSchema = z.object({
  studentId: z.string().trim().regex(STUDENT_ID_PATTERN, 'Invalid student ID format.'),
});
