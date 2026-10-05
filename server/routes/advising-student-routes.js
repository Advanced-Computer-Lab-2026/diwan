import { Router } from 'express';
import requireAuth from '../middleware/require-auth.js';
import requireRole from '../middleware/require-role.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import validate from '../middleware/validate.js';
import { ROLES } from '../config/constants.js';
import {
  listStudents,
  getStudentDetails,
  listAdvisorOptions
} from '../controllers/advising-student-controller.js';
import {
  listStudentsQuerySchema,
  studentIdParamsSchema
} from '../validators/advising-student-validators.js';

const router = Router();

// Restricted to Advisors who are members of the advising system.
const advisorOnly = [requireAuth, requireRole(ROLES.ADVISOR), requireAdvisingMember];

// Req 50-52: list, search and filter advising students.
router.get('/', ...advisorOnly, validate({ query: listStudentsQuerySchema }), listStudents);

// Req 52: options for the Advisor filter.
router.get('/advisors', ...advisorOnly, listAdvisorOptions);

// Req 53: open an advising student's details.
router.get('/:studentId', ...advisorOnly, validate({ params: studentIdParamsSchema }), getStudentDetails);

export default router;
