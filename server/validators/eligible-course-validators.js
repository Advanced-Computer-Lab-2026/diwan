import Joi from 'joi';

export const eligibleCourseQuerySchema = Joi.object({
  termId: Joi.string().hex().length(24).required(),
}).required().unknown(false).prefs({ stripUnknown: false, convert: false });
