import Joi from 'joi';

const objectId = Joi.string().hex().length(24);
const fullName = Joi.string().trim().min(2).max(120).messages({
  'string.empty': 'Enter the instructor\'s full name.',
  'string.min': 'Enter the instructor\'s full name.',
});
const email = Joi.string().trim().lowercase().max(200).pattern(/^[^\s@]+@guc\.edu\.eg$/).messages({
  'string.empty': 'Enter the instructor\'s GUC email.',
  'string.pattern.base': 'Use a GUC staff email ending in @guc.edu.eg.',
});
const office = Joi.string().trim().max(100).allow('');

export const idSchema = Joi.object({ id: objectId.required() });

// Sprint 3: the Administrator's instructor list
export const listQuerySchema = Joi.object({
  q: Joi.string().trim().max(200).allow(''),
  page: Joi.number().integer().min(1).default(1),
});

// Sprint 3: name and email are required; the office can be added later
export const createSchema = Joi.object({
  fullName: fullName.required(),
  email: email.required(),
  office,
});

export const updateSchema = Joi.object({ fullName, email, office }).min(1);
