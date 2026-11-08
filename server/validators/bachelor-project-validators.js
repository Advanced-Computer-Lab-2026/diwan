import Joi from 'joi';

export const bachelorSelectionSchema = Joi.object({
  termId: Joi.string().hex().length(24).required(),
  selected: Joi.boolean().required(),
  version: Joi.number().integer().min(0).allow(null).required(),
}).required().unknown(false).prefs({ stripUnknown: false, convert: false });
