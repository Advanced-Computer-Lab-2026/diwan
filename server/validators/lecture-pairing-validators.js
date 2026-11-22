import Joi from 'joi';

const objectId = Joi.string().hex().length(24);

export const slotParamsSchema = Joi.object({ id: objectId.required(), slotId: objectId.required() });

// Sprint 1 feedback: only the pairing changes here; times, rooms and capacity stay with the Administrator
export const pairingSchema = Joi.object({
  lectureGroup: Joi.number().integer().min(1).max(Number.MAX_SAFE_INTEGER).allow(null).required(),
});
