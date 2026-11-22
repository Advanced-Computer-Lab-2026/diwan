import StudentSchedule from '../models/student-schedule.js';
import { loadAdvisingDraft } from '../services/advising-draft.js';
import { withTermMutation } from '../services/term-mutation.js';
import { isAdvisingOpen } from '../utils/scheduling-preferences.js';

export const addStudentDraftCourse = (req, res) => withTermMutation(req.body.termId, async () => {
  const { termId, courseId, version } = req.body;
  const context = await loadAdvisingDraft(req.params.studentId, termId);
  const { student, term, schedule, view } = context;
  if (!student) return res.status(404).json({ message: 'Advising student not found' });
  if (!term) return res.status(404).json({ message: 'Academic term not found' });
  const course = context.courses.find(({ _id }) => String(_id) === courseId.toLowerCase());
  if (!course) return res.status(404).json({ message: 'Course not found' });
  if (!schedule) return res.status(409).json({ message: 'Create a Draft schedule before adding courses' });
  if (view.draft.version !== version) {
    return res.status(409).json({ message: 'The schedule changed. Reload courses before adding again.' });
  }
  if (context.courseIds.some((id) => String(id) === String(course._id))) {
    return res.status(409).json({ message: 'The course is already selected' });
  }
  const candidate = view.courses.find(({ id }) => id === String(course._id));
  if (!candidate) return res.status(409).json({ message: 'The course is no longer eligible for this student and term' });
  if (!candidate.canAdd) {
    return res.status(409).json({ message: candidate.blockingReasons.join(' '), errors: candidate.blockingReasons });
  }

  const result = await StudentSchedule.updateOne({
    _id: schedule._id, status: 'Draft', __v: version, updatedAt: schedule.updatedAt,
    courseIds: schedule.courseIds ?? { $exists: false },
    slotIds: schedule.slotIds, bachelorProject: schedule.bachelorProject ?? null,
  }, { $addToSet: { courseIds: course._id }, $inc: { __v: 1 } }, { runValidators: true });
  if (result.matchedCount !== 1) {
    return res.status(409).json({ message: 'The schedule changed. Reload courses before adding again.' });
  }
  const updated = await loadAdvisingDraft(req.params.studentId, termId);
  const confirmed = updated.view?.courses.find(({ id, selected }) => id === String(course._id) && selected);
  const hours = updated.view?.draft;
  const advisingOpen = Number.isFinite(new Date(updated.term?.advisingDeadline).getTime()) && isAdvisingOpen(updated.term);
  if (!confirmed || !advisingOpen || !Number.isFinite(hours?.allowedCreditHours) ||
      !Number.isFinite(hours?.selectedCreditHours) || hours.selectedCreditHours > hours.allowedCreditHours) {
    const filter = {
      _id: schedule._id, status: 'Draft', __v: version + 1,
      courseIds: [...(schedule.courseIds ?? []), course._id],
      slotIds: schedule.slotIds, bachelorProject: schedule.bachelorProject ?? null,
    };
    const saved = await StudentSchedule.findOne(filter).select('courseIds updatedAt').lean();
    const rollback = saved && await StudentSchedule.updateOne({
      ...filter, courseIds: saved.courseIds, updatedAt: saved.updatedAt,
    }, {
      ...(schedule.courseIds ? { $set: { courseIds: schedule.courseIds } } : { $unset: { courseIds: '' } }),
      $inc: { __v: 1 },
    });
    return res.status(409).json({ message: rollback?.matchedCount === 1
      ? 'Course eligibility changed while saving. The addition was rolled back; reload courses.'
      : 'Someone else changed this draft at the same time. Reload the page and check it before continuing.' });
  }
  return res.json(updated.view);
});
