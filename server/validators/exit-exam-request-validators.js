import Joi from 'joi';

const objectId = Joi.string().hex().length(24);
const studentId = Joi.string().trim().pattern(/^\d+-\d+$/);

export const studentIdSchema = Joi.object({ studentId: studentId.required() });

// Req 108
export const createSchema = Joi.object({
  studentId: studentId.required(),
  courseId: objectId.required(),
  reason: Joi.string().trim().min(10).max(500).required(),
});