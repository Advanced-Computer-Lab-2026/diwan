import Joi from 'joi';

const objectId = Joi.string().hex().length(24);
const studentId = Joi.string().trim().pattern(/^\d+-\d+$/);

export const studentIdSchema = Joi.object({ studentId: studentId.required() });

// Req 62
export const createSchema = Joi.object({ studentId: studentId.required() });

// Req 63
export const mandatoryCoursesSchema = Joi.object({
  courseIds: Joi.array().items(objectId).unique().required(),
});

// Req 82: a reason is required to reopen a processed schedule
export const reopenSchema = Joi.object({
  reason: Joi.string().trim().min(5).max(500).required(),
}).required();
