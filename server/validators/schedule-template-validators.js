import Joi from 'joi';

const objectId = Joi.string().hex().length(24);

// The term, major and semester a template belongs to
const semesterFields = {
  termId: objectId.required(),
  major: Joi.string().valid('CS', 'DMET').required(),
  semester: Joi.number().integer().min(1).max(10).required(),
};

// Req 28: query string for listing a semester's study groups
export const studyGroupsSchema = Joi.object(semesterFields);

// Req 28. The slots are not sent: the server works them out from the study group number.
// createdBy is not here either: it comes from the logged-in coordinator
export const scheduleTemplateSchema = Joi.object({
  ...semesterFields,
  studyGroup: Joi.number().integer().min(1).required(),
});


// Req 29: the template id in the URL, e.g. /api/schedule-templates/<id>/refresh
export const templateIdSchema = Joi.object({ id: objectId.required() });

// Req 29: publish (true) or unpublish (false)
export const templatePublishedSchema = Joi.object({ isPublished: Joi.boolean().required() });


// Req 30: the students to assign to a study group
export const studentIdsSchema = Joi.object({ studentIds: Joi.array().items(objectId).min(1).unique().required() });