import { z } from 'zod';
import { COURSE_TYPES, COURSE_CODE_PATTERN, MAJORS, SEASONS, SEMESTER_RANGE } from '../config/constants.js';
import { normalizeCourseCode, toCodeKey } from '../utils/course-catalogue.js';

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;
const COURSE_TYPE_VALUES = Object.values(COURSE_TYPES);

const requiredMessage = (required, otherwise) => (issue) => (issue.input === undefined ? required : otherwise);

const courseCode = (label) =>
  z
    .string({ error: requiredMessage(`${label} is required.`, `${label} must be text.`) })
    .transform(normalizeCourseCode)
    .pipe(
      z
        .string()
        // abort: an empty code should only say "is required", not also "must look like CSEN 301".
        .min(1, { error: `${label} is required.`, abort: true })
        .regex(COURSE_CODE_PATTERN, `${label} must look like CSEN 301.`),
    );

const hours = (label) =>
  z
    .number({ error: `${label} must be a number.` })
    .int(`${label} must be a whole number.`)
    .min(0, `${label} cannot be negative.`)
    .max(12, `${label} cannot exceed 12.`);

const noRepeats = (values) => new Set(values).size === values.length;

const studyPlanEntry = z.object({
  major: z.enum(MAJORS, { error: 'Major must be CSEN or DMET.' }),
  semester: z
    .number({ error: 'Semester must be a number.' })
    .int('Semester must be a whole number.')
    .min(SEMESTER_RANGE.MIN, `Semester must be between ${SEMESTER_RANGE.MIN} and ${SEMESTER_RANGE.MAX}.`)
    .max(SEMESTER_RANGE.MAX, `Semester must be between ${SEMESTER_RANGE.MIN} and ${SEMESTER_RANGE.MAX}.`),
});

// One course as JSON. The CSV import (req 128) converts each row to this shape and reuses it,
// so a course is validated the same way whether it comes from the form or a file.
const courseFields = {
  code: courseCode('Course code'),
  name: z
    .string({ error: requiredMessage('Course name is required.', 'Course name must be text.') })
    .trim()
    .min(1, 'Course name is required.')
    .max(120, 'Course name cannot exceed 120 characters.'),
  creditHours: z
    .number({ error: requiredMessage('Credit hours are required.', 'Credit hours must be a number.') })
    .int('Credit hours must be a whole number.')
    .min(1, 'Credit hours must be between 1 and 12.')
    .max(12, 'Credit hours must be between 1 and 12.'),
  lectureHours: hours('Lecture hours').optional(),
  tutorialHours: hours('Tutorial hours').optional(),
  labHours: hours('Lab hours').optional(),
  type: z.enum(COURSE_TYPE_VALUES, { error: 'Course type must be core, elective or huma.' }),
  studyPlan: z
    .array(studyPlanEntry, { error: 'Choose at least one major.' })
    .min(1, 'Choose at least one major.')
    .refine((plan) => noRepeats(plan.map((entry) => entry.major)), 'Each major can appear only once.'),
  offeringSeasons: z
    .array(z.enum(SEASONS, { error: 'Season must be Winter, Spring or Summer.' }), {
      error: 'Choose at least one offering season.',
    })
    .min(1, 'Choose at least one offering season.')
    .refine(noRepeats, 'Each season can appear only once.'),
  prerequisites: z
    .array(courseCode('Prerequisite'), { error: 'Prerequisites must be a list of course codes.' })
    .max(10, 'A course can have at most 10 prerequisites.')
    .refine((codes) => noRepeats(codes.map(toCodeKey)), 'A prerequisite can appear only once.'),
};

export const courseRecordSchema = z.object({ ...courseFields, prerequisites: courseFields.prerequisites.default([]) });

export const createCourseSchema = courseRecordSchema;

export const updateCourseSchema = z
  .object(courseFields)
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Send at least one field to update.');

export const listCoursesSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  major: z.enum(MAJORS).optional(),
  type: z.enum(COURSE_TYPE_VALUES).optional(),
  semester: z.coerce.number().int().min(SEMESTER_RANGE.MIN).max(SEMESTER_RANGE.MAX).optional(),
  season: z.enum(SEASONS).optional(),
});

export const courseIdParamsSchema = z.object({
  courseId: z.string().regex(OBJECT_ID_PATTERN, 'Invalid course ID.'),
});
