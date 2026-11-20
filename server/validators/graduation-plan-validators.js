import Joi from 'joi';
import { GRADUATION_PLAN_STATUSES } from '../models/graduation-plan.js';

const objectId = Joi.string().hex().length(24);
const studentId = Joi.string().trim().pattern(/^\d+-\d+$/);

export const idSchema = Joi.object({ id: objectId.required() });

export const studentIdSchema = Joi.object({ studentId: studentId.required() });

// Req 103: each remaining course placed in one of the next terms
const entries = Joi.array().items(Joi.object({
  courseId: objectId.required(),
  termId: objectId.required(),
})).max(100).default([]);

// Req 103, 106
export const createSchema = Joi.object({
  studentId: studentId.required(),
  entries,
});

// Req 104
export const updateSchema = Joi.object({
  entries: entries.required(),
});

// Req 110-112: status, Advisor and submission date filters, and the search
export const listQuerySchema = Joi.object({
  q: Joi.string().trim().max(200).allow(''),
  status: Joi.string().valid(...GRADUATION_PLAN_STATUSES),
  advisor: objectId,
  from: Joi.date().iso(),
  to: Joi.date().iso().min(Joi.ref('from')),
  page: Joi.number().integer().min(1).default(1),
});

// Req 113
export const decisionSchema = Joi.object({
  decision: Joi.string().valid('Accepted', 'Rejected').required(),
  responseNote: Joi.string().trim().min(1).max(500).required(),
});
