import Joi from 'joi';

const objectId = Joi.string().hex().length(24);
const note = Joi.string().trim().max(500).allow('').default('');

export const idSchema = Joi.object({
  id: objectId.required(),
});

// Req 40
export const createSchema = Joi.object({
  currentSlotId: objectId.required(),
  note,
});

// Reqs 44-45
export const listQuerySchema = Joi.object({
  q: Joi.string().trim().max(100).allow(''),
  status: Joi.string().valid('Pending', 'Approved', 'Rejected', 'Withdrawn'),
  advisor: objectId,
  course: Joi.string().trim().max(20).pattern(/^[A-Za-z]+ \d{3,4}$/),
  from: Joi.date().iso(),
  to: Joi.date().iso().min(Joi.ref('from')),
  page: Joi.number().integer().min(1).default(1),
});

// Req 48
export const decisionSchema = Joi.object({
  decision: Joi.string().valid('Approved', 'Rejected').required(),
  replacementSlotId: objectId.when('decision', {
    is: 'Approved', then: Joi.required(), otherwise: Joi.forbidden(),
  }),
  responseNote: note,
});
