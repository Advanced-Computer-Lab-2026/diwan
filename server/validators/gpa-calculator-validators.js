import Joi from 'joi';
import { GPA_GRADE_VALUES } from '../utils/gpa-calculator.js';

const objectId = Joi.string().hex().length(24);

// Sprint 3 GPA calculator: one expected grade per course
export const previewSchema = Joi.object({
  courses: Joi.array().items(Joi.object({
    courseId: objectId.required().messages({ 'string.length': 'Choose a course from the list', 'string.hex': 'Choose a course from the list' }),
    grade: Joi.number().valid(...GPA_GRADE_VALUES).required().messages({ 'any.only': 'Choose a grade on the GUC scale', 'any.required': 'Choose a grade' }),
  })).min(1).max(60).unique('courseId').required().messages({
    'array.min': 'Choose an expected grade for at least one course',
    'array.unique': 'Each course can have only one expected grade',
    'any.required': 'Choose an expected grade for at least one course',
  }),
});
