import Joi from 'joi';
import { DEFERRED_CHARGE_STATUSES } from '../models/deferred-charge.js';
import { SETTLEMENT_OPTIONS } from '../models/extra-hours-request.js';
import { PAYMENT_STATUSES } from '../models/payment.js';

const objectId = Joi.string().hex().length(24);
const cairoDay = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/);
export const FINANCIAL_RECORD_STATUSES = [...new Set([...PAYMENT_STATUSES, ...DEFERRED_CHARGE_STATUSES])];

// Req 99-100
const filters = {
  q: Joi.string().trim().max(200).allow(''),
  status: Joi.string().valid(...FINANCIAL_RECORD_STATUSES),
  settlementOption: Joi.string().valid(...SETTLEMENT_OPTIONS),
  from: cairoDay,
  to: cairoDay,
};

export const idSchema = Joi.object({ id: objectId.required() });
export const requestIdSchema = Joi.object({ requestId: objectId.required() });

// Req 98-100
export const listQuerySchema = Joi.object({ ...filters, page: Joi.number().integer().min(1).default(1) });

// Req 127
export const exportQuerySchema = Joi.object(filters);

// Req 102
export const reversalRequestSchema = Joi.object({
  requestId: objectId.required(),
  note: Joi.string().trim().min(1).max(500).required(),
});
export const reversalSchema = Joi.object({ responseNote: Joi.string().trim().max(500).allow('').default('') });
