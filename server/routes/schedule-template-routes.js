import { Router } from 'express';
import {
  assignTemplateStudents,
  createScheduleTemplate,
  listGroups,
  listTemplateStudents,
  previewScheduleTemplate,
  refreshScheduleTemplate,
  setTemplatePublished,
} from '../controllers/schedule-template-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import { validate } from '../middleware/validate.js';
import {
  scheduleTemplateSchema,
  studentIdsSchema,
  groupsSchema,
  templateIdSchema,
  templatePublishedSchema,
} from '../validators/schedule-template-validators.js';

const router = Router();

// Every schedule template action needs a logged-in Coordinator (req 1 login)
router.use(protect, authorize('coordinator'));

// Req 28
router.get('/groups', validate(groupsSchema, 'query'), listGroups);
router.get('/preview', validate(scheduleTemplateSchema, 'query'), previewScheduleTemplate);
router.post('/', validate(scheduleTemplateSchema), createScheduleTemplate);

// Req 29
router.post('/:id/refresh', validate(templateIdSchema, 'params'), refreshScheduleTemplate);
router.patch('/:id', validate(templateIdSchema, 'params'), validate(templatePublishedSchema), setTemplatePublished);

// Req 30
router.get('/:id/students', validate(templateIdSchema, 'params'), listTemplateStudents);
router.post('/:id/students', validate(templateIdSchema, 'params'), validate(studentIdsSchema), assignTemplateStudents);

export default router;