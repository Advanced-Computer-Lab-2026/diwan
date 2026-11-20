import Joi from 'joi';

const objectId = Joi.string().hex().length(24);
const exact = (fields) => Joi.object(fields).required().unknown(false)
  .prefs({ stripUnknown: false, convert: false }).custom((value, helpers) =>
    Object.keys(helpers.original).some((key) => !Object.hasOwn(fields, key)) ? helpers.error('any.invalid') : value);

// Req 75-78: identities and group definitions come from the server, not the request body.
export const paramsSchema = exact({
  studentId: Joi.string().pattern(/^\d+-\d+$/).required(),
  courseId: objectId.required(),
});
export const querySchema = exact({ termId: objectId.required() });
const mutationFields = {
  termId: objectId.required(),
  version: Joi.number().integer().min(0).max(Number.MAX_SAFE_INTEGER - 1).required(),
  slotId: objectId.required(),
  definitionToken: Joi.string().pattern(/^[a-f\d]{64}$/).required(),
};
export const mutationSchema = exact(mutationFields);
export const changeSchema = exact({ ...mutationFields, currentSlotId: objectId.required() });
