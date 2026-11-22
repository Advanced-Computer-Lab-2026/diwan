import Joi from 'joi';
import { SEMESTER_SEASONS } from '../utils/probation.js';

// The student in the URL, e.g. /api/semester-gpas/students/64-12345
export const studentIdSchema = Joi.object({
  studentId: Joi.string().trim().pattern(/^\d+-\d+$/).required().messages({
    'string.pattern.base': 'Student ID must look like 64-12345',
  }),
});

// Req 118: one semester's cumulative GPA
export const semesterGpaSchema = Joi.object({
  academicYear: Joi.string().trim().pattern(/^\d{4}\/\d{4}$/).required()
    .custom((value, helpers) => (Number(value.slice(5)) === Number(value.slice(0, 4)) + 1 ? value : helpers.error('academicYear.order')))
    .messages({
      'any.required': 'Enter the academic year',
      'string.empty': 'Enter the academic year',
      'string.pattern.base': 'Academic year must look like 2025/2026',
      'academicYear.order': 'The second year must be the first year + 1, e.g. 2025/2026',
    }),
  season: Joi.string().valid(...SEMESTER_SEASONS).required().messages({
    'any.required': 'Choose the semester',
    'any.only': 'Season must be Winter, Spring or Summer',
  }),
  gpa: Joi.number().min(0.7).max(5).precision(2).required().messages({
    'any.required': 'Enter the GPA',
    'number.base': 'GPA must be a number',
    'number.min': 'GPA must be between 0.7 and 5.0',
    'number.max': 'GPA must be between 0.7 and 5.0',
  }),
});
