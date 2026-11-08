import Joi from 'joi';

const objectId = Joi.string().hex().length(24);

export const idSchema = Joi.object({
  id: objectId.required(),
});

// Req 40
export const createSchema = Joi.object({
  currentSlotId: objectId.required(),
  note: Joi.string().trim().max(500).allow('').default(''),
});
