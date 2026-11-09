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
