import Joi from 'joi';
import { MAJOR_CHANGE_REQUEST_STATUSES } from '../models/major-change-request.js';
import { MAJORS } from '../utils/major-change.js';

const objectId = Joi.string().hex().length(24);

export const idSchema = Joi.object({ id: objectId.required() });

// Sprint 3: the Coordinator's list, newest first
export const listQuerySchema = Joi.object({
  q: Joi.string().trim().max(200).allow(''),
  status: Joi.string().valid(...MAJOR_CHANGE_REQUEST_STATUSES),
  page: Joi.number().integer().min(1).default(1),
});

// Sprint 3: the student only chooses the major and explains why; who they are comes from the session
export const createSchema = Joi.object({
  toMajor: Joi.string().valid(...MAJORS).required().messages({ 'any.only': 'Choose CS or DMET.' }),
  reason: Joi.string().trim().min(10).max(500).required().messages({
    'string.empty': 'Explain why you want this major.',
    'string.min': 'Explain why you want this major in at least 10 characters.',
  }),
});

export const decisionSchema = Joi.object({
  decision: Joi.string().valid('Approved', 'Rejected').required(),
  responseNote: Joi.string().trim().max(500).allow(''),
});
