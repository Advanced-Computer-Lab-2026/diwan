import { apiRequest } from './api.js';

// The first argument is the logged-in user, because the team's useResource hook passes it
// to every service function. It isn't used: the backend works out who you are itself.

// For the term dropdown
export function getAcademicTerms(user, { signal } = {}) {
  return apiRequest('/academic-terms', { signal });
}

// The study groups of a major + semester, and whether each already has a template (req 28)
export function getStudyGroups(user, termId, major, semester, { signal } = {}) {
  const query = new URLSearchParams({ termId, major, semester });
  return apiRequest(`/schedule-templates/study-groups?${query}`, { signal });
}

// Study group N's weekly schedule and any problems, before creating its template (req 28)
export function getScheduleTemplatePreview(user, termId, major, semester, studyGroup, { signal } = {}) {
  const query = new URLSearchParams({ termId, major, semester, studyGroup });
  return apiRequest(`/schedule-templates/preview?${query}`, { signal });
}

// Saves a new template (req 28). The server works out the groups from the study group number
export function createScheduleTemplate(user, template) {
  return apiRequest('/schedule-templates', { method: 'POST', body: template });
}

// Brings a template up to date with the Administrator's current offerings (req 29)
export function refreshScheduleTemplate(user, templateId) {
  return apiRequest(`/schedule-templates/${templateId}/refresh`, { method: 'POST' });
}

// Publishes (true) or unpublishes (false) a template (req 29)
export function setTemplatePublished(user, templateId, isPublished) {
  return apiRequest(`/schedule-templates/${templateId}`, { method: 'PATCH', body: { isPublished } });
}

// The active Normal students who can be in a template's study group, and the group each is in now (req 30)
export function getTemplateStudents(user, templateId, { signal } = {}) {
  return apiRequest(`/schedule-templates/${templateId}/students`, { signal });
}

// Assigns (or moves) students into a template's study group (req 30). Returns one result per student
export function assignTemplateStudents(user, templateId, studentIds) {
  return apiRequest(`/schedule-templates/${templateId}/students`, { method: 'POST', body: { studentIds } });
}
