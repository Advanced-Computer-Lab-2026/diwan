import Joi from 'joi';
import { EXTRA_HOURS_REQUEST_STATUSES, SETTLEMENT_OPTIONS, SETTLEMENT_STATUSES } from '../models/extra-hours-request.js';

const objectId = Joi.string().hex().length(24);
const studentId = Joi.string().trim().pattern(/^\d+-\d+$/);

export const idSchema = Joi.object({ id: objectId.required() });
export const studentIdSchema = Joi.object({ studentId: studentId.required() });

// Req 85-86
export const listQuerySchema = Joi.object({
  q: Joi.string().trim().max(200).allow(''),
  status: Joi.string().valid(...EXTRA_HOURS_REQUEST_STATUSES),
  advisor: objectId,
  settlementOption: Joi.string().valid(...SETTLEMENT_OPTIONS),
  settlementStatus: Joi.string().valid(...SETTLEMENT_STATUSES),
  page: Joi.number().integer().min(1).default(1),
});

// Req 83
export const createSchema = Joi.object({
  studentId: studentId.required(),
  courseIds: Joi.array().items(objectId).min(1).unique().required(),
  note: Joi.string().trim().max(500).allow(''),
});

// Req 87
export const decisionSchema = Joi.object({
  decision: Joi.string().valid('Approved', 'Rejected').required(),
  responseNote: Joi.string().trim().max(500).required(),
});
