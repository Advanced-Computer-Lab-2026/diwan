import Joi from 'joi';

// Req 31: the student in the URL, e.g. /api/schedules/students/64-12345
export const studentIdSchema = Joi.object({
  studentId: Joi.string().trim().pattern(/^\d+-\d+$/).required().messages({
    'string.pattern.base': 'Student ID must look like 64-12345',
  }),
});

// Optional ?termId=; without it the current term is used
export const scheduleQuerySchema = Joi.object({ termId: Joi.string().hex().length(24) });

export const draftCourseMutationSchema = Joi.object({
  termId: Joi.string().hex().length(24).required(),
  courseId: Joi.string().hex().length(24).required(),
  version: Joi.number().integer().min(0).max(Number.MAX_SAFE_INTEGER - 1).required(),
}).required().unknown(false).prefs({ stripUnknown: false, convert: false }).custom((value, helpers) => {
  // Joi removes __proto__ before its unknown-key check, so inspect the original body too.
  return Object.keys(helpers.original).some((key) => !['termId', 'courseId', 'version'].includes(key))
    ? helpers.error('any.invalid') : value;
});
