import Joi from 'joi';

const objectId = Joi.string().hex().length(24);

export const idSchema = Joi.object({ id: objectId.required() });

// Req 35: the student chooses only the desired groups; their current group comes from the server
export const createSchema = Joi.object({
  desiredTemplateIds: Joi.array().items(objectId.required()).min(1).max(50).unique().required(),
}).required();
