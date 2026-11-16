import { loadAdvisingDraft } from '../services/advising-draft.js';

export const getStudentEligibleCourses = async (req, res) => {
  const { student, term, view } = await loadAdvisingDraft(req.params.studentId, req.validated.termId);
  if (!student) return res.status(404).json({ message: 'Advising student not found' });
  if (!term) return res.status(404).json({ message: 'Academic term not found' });
  return res.json(view);
};
