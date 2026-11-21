import Joi from 'joi';
import { SCHEDULE_ACTIVITY_ACTIONS } from '../models/schedule-activity.js';

const cairoDay = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).custom((value, helpers) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return helpers.error('any.invalid');
  }
  return value;
});

const filters = {
  q: Joi.string().trim().max(200).allow(''),
  action: Joi.string().valid(...SCHEDULE_ACTIVITY_ACTIONS),
  from: cairoDay,
  to: cairoDay,
};

export const listQuerySchema = Joi.object({
  ...filters,
  page: Joi.number().integer().min(1).default(1),
}).custom((value, helpers) => (
  value.from && value.to && value.from > value.to
    ? helpers.error('any.invalid')
    : value
));

export const exportQuerySchema = Joi.object(filters).custom((value, helpers) => (
  value.from && value.to && value.from > value.to
    ? helpers.error('any.invalid')
    : value
));

export const studentIdSchema = Joi.object({
  studentId: Joi.string().pattern(/^\d+-\d+$/).required(),
});
