import Joi from 'joi';
import { MANDATORY_COURSE_REMOVAL_REASONS, MANDATORY_COURSE_REMOVAL_STATUSES } from '../models/mandatory-course-removal.js';

const objectId = Joi.string().hex().length(24);

export const idSchema = Joi.object({ id: objectId.required() });

// Req 66-67
export const listQuerySchema = Joi.object({
  q: Joi.string().trim().max(200).allow(''),
  status: Joi.string().valid(...MANDATORY_COURSE_REMOVAL_STATUSES),
  advisor: objectId,
  from: Joi.date().iso(),
  to: Joi.date().iso().when('from', { is: Joi.exist(), then: Joi.date().min(Joi.ref('from')) }),
  page: Joi.number().integer().min(1).default(1),
});

// Req 64
export const createSchema = Joi.object({
  studentId: Joi.string().trim().pattern(/^\d+-\d+$/).required(),
  courseId: objectId.required(),
  reason: Joi.string().valid(...MANDATORY_COURSE_REMOVAL_REASONS).required(),
  note: Joi.string().trim().max(500).required(),
});

// Req 69
export const decisionSchema = Joi.object({
  decision: Joi.string().valid('Approved', 'Rejected').required(),
  responseNote: Joi.string().trim().max(500).required(),
});
