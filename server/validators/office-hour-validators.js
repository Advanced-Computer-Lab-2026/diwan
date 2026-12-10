import Joi from 'joi';

const objectId = Joi.string().hex().length(24);
const time = Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).messages({ 'string.pattern.base': 'Enter a time like 10:30.' });

export const idSchema = Joi.object({ id: objectId.required() });

// Sprint 3: the advisor's own slots, upcoming (soonest first) or past (latest first)
export const listQuerySchema = Joi.object({
  when: Joi.string().valid('upcoming', 'past').default('upcoming'),
  page: Joi.number().integer().min(1).default(1),
});

// Sprint 3: a Cairo date and times; the server turns them into instants
export const createSchema = Joi.object({
  date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required().messages({ 'string.pattern.base': 'Choose a date.' }),
  startTime: time.required(),
  endTime: time.required(),
  location: Joi.string().trim().min(2).max(200).required().messages({
    'string.empty': 'Enter where the office hour takes place.',
    'string.min': 'Enter where the office hour takes place.',
  }),
});
