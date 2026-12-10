import Joi from 'joi';
import { ADVISING_FEEDBACK_RATINGS } from '../models/advising-feedback.js';

const objectId = Joi.string().hex().length(24);
const rating = Joi.number().integer().valid(...ADVISING_FEEDBACK_RATINGS).messages({ 'any.only': 'Choose from 1 to 5 stars.', 'any.required': 'Choose from 1 to 5 stars.' });
const comment = Joi.string().trim().max(500).allow('').messages({ 'string.max': 'Keep the comment under 500 characters.' });

export const idSchema = Joi.object({ id: objectId.required() });
export const advisorIdSchema = Joi.object({ advisorId: objectId.required() });

// Sprint 3: the student rates one processed term
export const createSchema = Joi.object({ termId: objectId.required(), rating: rating.required(), comment });
export const updateSchema = Joi.object({ rating, comment }).min(1);

// Sprint 3: the Coordinator's per-advisor averages, optionally for one term
export const listQuerySchema = Joi.object({
  term: objectId,
  page: Joi.number().integer().min(1).default(1),
});
