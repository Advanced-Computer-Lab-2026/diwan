import Joi from 'joi';

// Req 31: the student in the URL, e.g. /api/schedules/students/64-12345
export const studentIdSchema = Joi.object({
  studentId: Joi.string().trim().pattern(/^\d+-\d+$/).required().messages({
    'string.pattern.base': 'Student ID must look like 64-12345',
  }),
});

// Optional ?termId=; without it the current term is used
export const scheduleQuerySchema = Joi.object({ termId: Joi.string().hex().length(24) });
