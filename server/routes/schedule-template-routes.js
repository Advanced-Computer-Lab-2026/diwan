import { Router } from 'express';
import {
  assignTemplateStudents,
  createScheduleTemplate,
  listStudyGroups,
  listTemplateStudents,
  previewScheduleTemplate,
  refreshScheduleTemplate,
  setTemplatePublished,
} from '../controllers/schedule-template-controller.js';
import { requireRole } from '../middleware/require-role.js';
import { validate } from '../middleware/validate.js';
import {
  scheduleTemplateSchema,
  studentIdsSchema,
  studyGroupsSchema,
  templateIdSchema,
  templatePublishedSchema,
} from '../validators/schedule-template-validators.js';

const router = Router();

// Req 28
router.get('/study-groups', requireRole('coordinator'), validate(studyGroupsSchema, 'query'), listStudyGroups);
router.get('/preview', requireRole('coordinator'), validate(scheduleTemplateSchema, 'query'), previewScheduleTemplate);
router.post('/', requireRole('coordinator'), validate(scheduleTemplateSchema), createScheduleTemplate);

// Req 29
router.post('/:id/refresh', requireRole('coordinator'), validate(templateIdSchema, 'params'), refreshScheduleTemplate);
router.patch('/:id', requireRole('coordinator'), validate(templateIdSchema, 'params'), validate(templatePublishedSchema), setTemplatePublished);

// Req 30
router.get('/:id/students', requireRole('coordinator'), validate(templateIdSchema, 'params'), listTemplateStudents);
router.post('/:id/students', requireRole('coordinator'), validate(templateIdSchema, 'params'), validate(studentIdsSchema), assignTemplateStudents);

export default router;
