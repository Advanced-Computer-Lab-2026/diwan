import { ApiError, request } from './api.js';

const SEASONS = ['Winter', 'Spring', 'Summer'];

// Req 74: reads never create a draft or change its saved timestamp.
export async function getStudentSavedDrafts(_user, studentId, options) {
  const data = await request(`/saved-drafts/students/${encodeURIComponent(studentId)}`, {
    method: 'GET', signal: options?.signal,
  });
  if (data?.student?.studentId !== studentId || typeof data.student.fullName !== 'string' || !data.student.fullName.trim()
    || !Array.isArray(data.items) || data.items.some((draft) => !draft
      || typeof draft.id !== 'string' || !draft.id.trim() || draft.status !== 'Draft'
      || !(draft.term === null || (draft.term && typeof draft.term.id === 'string' && draft.term.id.trim()
        && SEASONS.includes(draft.term.season) && typeof draft.term.academicYear === 'string' && draft.term.academicYear.trim()))
      || !(draft.version === null || (Number.isSafeInteger(draft.version) && draft.version >= 0))
      || !(draft.lastSavedAt === null || (typeof draft.lastSavedAt === 'string'
        && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(draft.lastSavedAt) && Number.isFinite(Date.parse(draft.lastSavedAt))))
      || typeof draft.canEdit !== 'boolean' || !Array.isArray(draft.editBlockingReasons)
      || draft.editBlockingReasons.some((reason) => typeof reason !== 'string' || !reason.trim()))) {
    throw new ApiError('The server returned an invalid saved-drafts record.', 502);
  }
  return data;
}
