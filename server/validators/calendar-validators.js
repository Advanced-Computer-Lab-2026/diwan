import Joi from 'joi';

// Req 116: what Google adds to the return address. Its other values (scope, authuser, prompt) are dropped.
export const googleCallbackSchema = Joi.object({
  code: Joi.string().max(2048),
  state: Joi.string().max(256),
  error: Joi.string().max(256),
});
