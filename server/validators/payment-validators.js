import Joi from 'joi';
import { SETTLEMENT_OPTIONS } from '../models/extra-hours-request.js';
import { PAYMENT_METHODS } from '../models/payment.js';

const objectId = Joi.string().hex().length(24);

export const idSchema = Joi.object({ id: objectId.required() });

// Req 90-92: pay now (wallet or gateway) or add the amount to the next installment. The amount is never sent.
export const createSchema = Joi.object({
  requestId: objectId.required(),
  settlementOption: Joi.string().valid(...SETTLEMENT_OPTIONS).required(),
  method: Joi.string().valid(...PAYMENT_METHODS).when('settlementOption', { is: 'Pay Now', then: Joi.required(), otherwise: Joi.forbidden() }),
});

// Req 91: the simulated sandbox gateway
export const sessionIdSchema = Joi.object({ sessionId: Joi.string().pattern(/^sim_[0-9a-f-]{36}$/).required() });
export const simulatedGatewaySchema = Joi.object({ action: Joi.string().valid('pay', 'decline', 'cancel').required() });
