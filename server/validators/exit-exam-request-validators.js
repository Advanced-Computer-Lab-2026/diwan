import Joi from 'joi';
import { EXIT_EXAM_REQUEST_STATUSES } from '../models/exit-exam-request.js';

const objectId = Joi.string().hex().length(24);
const studentId = Joi.string().trim().pattern(/^\d+-\d+$/);
export const idSchema = Joi.object({ id: objectId.required() });

export const studentIdSchema = Joi.object({ studentId: studentId.required() });

// Req 108
export const createSchema = Joi.object({
  studentId: studentId.required(),
  courseId: objectId.required(),
  reason: Joi.string().trim().min(10).max(500).required(),
});

// Req 109: the Coordinator's list, newest first
export const listQuerySchema = Joi.object({
  q: Joi.string().trim().max(200).allow(''),
  status: Joi.string().valid(...EXIT_EXAM_REQUEST_STATUSES),
  page: Joi.number().integer().min(1).default(1),
});

// Req 109
export const decisionSchema = Joi.object({
  decision: Joi.string().valid('Approved', 'Rejected').required(),
  responseNote: Joi.string().trim().min(1).max(500).required(),
});