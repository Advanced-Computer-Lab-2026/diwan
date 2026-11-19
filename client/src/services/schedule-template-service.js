import { request } from './api.js';

// The first argument is the logged-in user, because the team's useResource hook passes it
// to every service function. It isn't used: the backend works out who you are itself.

// For the term dropdown (GET /api/terms, reqs 16-17), newest term first
export async function getAcademicTerms(user, options) {
  const { data } = await request('/terms', options);
  return data;
}

// The groups of a major + semester: each tutorial with its lecture group, and whether it already has a template (req 28)
export function getStudyGroups(user, termId, major, semester, options) {
  const query = new URLSearchParams({ termId, major, semester });
  return request(`/schedule-templates/study-groups?${query}`, options);
}

// A tutorial group's weekly schedule, its lecture group and any problems, before creating its template (req 28)
export function getScheduleTemplatePreview(user, termId, major, semester, tutorialGroup, options) {
  const query = new URLSearchParams({ termId, major, semester, tutorialGroup });
  return request(`/schedule-templates/preview?${query}`, options);
}

// Saves a new template (req 28). The server works out the lecture group and the slots from the tutorial group
export function createScheduleTemplate(user, template) {
  return request('/schedule-templates', { method: 'POST', body: template });
}

// Brings a template up to date with the Administrator's current offerings (req 29)
export function refreshScheduleTemplate(user, templateId) {
  return request(`/schedule-templates/${templateId}/refresh`, { method: 'POST' });
}

// Publishes (true) or unpublishes (false) a template (req 29)
export function setTemplatePublished(user, templateId, isPublished) {
  return request(`/schedule-templates/${templateId}`, { method: 'PATCH', body: { isPublished } });
}

// The active Normal students who can be in a template's group, and the group each is in now (req 30)
export function getTemplateStudents(user, templateId, options) {
  return request(`/schedule-templates/${templateId}/students`, options);
}

// Assigns (or moves) students into a template's group (req 30). Returns one result per student
export function assignTemplateStudents(user, templateId, studentIds) {
  return request(`/schedule-templates/${templateId}/students`, { method: 'POST', body: { studentIds } });
}