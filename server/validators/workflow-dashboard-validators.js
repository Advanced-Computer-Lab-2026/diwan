import Joi from 'joi';
import { workflowStates } from '../utils/student-directory.js';
import { awaitingRequestTypes } from '../utils/workflow-dashboard.js';

export const listQuerySchema = Joi.object({
  // Req 122: the term to show; the term whose classes are running when left out
  termId: Joi.string().hex().length(24),
  q: Joi.string().trim().max(200).allow('').default(''),
  status: Joi.string().valid(...workflowStates, '').default(''),
  requestType: Joi.string().valid(...awaitingRequestTypes, '').default(''),
  page: Joi.number().integer().min(1).default(1),
});
