import Joi from 'joi';

const objectId = Joi.string().hex().length(24);
const studentId = Joi.string().trim().pattern(/^\d+-\d+$/);

export const idSchema = Joi.object({ id: objectId.required() });

export const studentIdSchema = Joi.object({ studentId: studentId.required() });

// Req 103: each remaining course placed in one of the next terms
const entries = Joi.array().items(Joi.object({
  courseId: objectId.required(),
  termId: objectId.required(),
})).max(100).default([]);

// Req 103, 106
export const createSchema = Joi.object({
  studentId: studentId.required(),
  entries,
});

// Req 104
export const updateSchema = Joi.object({
  entries: entries.required(),
});
