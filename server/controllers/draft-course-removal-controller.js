import mongoose from 'mongoose';
import Slot from '../models/slot.js';
import StudentSchedule from '../models/student-schedule.js';
import { loadAdvisingDraft } from '../services/advising-draft.js';
import { withTermMutation } from '../services/term-mutation.js';
import AppError from '../utils/app-error.js';
import { latestCourseRecords } from '../utils/mandatory-courses.js';
import { isAdvisingOpen } from '../utils/scheduling-preferences.js';

const advisingOpen = (term) => Number.isFinite(new Date(term?.advisingDeadline).getTime()) && isAdvisingOpen(term);
const changed = () => new AppError(409, 'The schedule changed. Reload courses before removing again.');

const requireRemoval = (context, courseId, version) => {
  if (!context.student) throw new AppError(404, 'Advising student not found');
  if (!context.term) throw new AppError(404, 'Academic term not found');
  if (!context.schedule) throw new AppError(409, 'Create a Draft schedule before removing courses');
  if (context.view.draft.version !== version) throw changed();
  const course = context.view.selectedCourses.find(({ id }) => id === courseId);
  if (!course) throw new AppError(409, 'The course is not selected in this schedule');
  if (!context.view.draft.canRemove || course.mandatory !== false) {
    throw new AppError(409, course.blockingReasons.join(' '));
  }
  if (course.assignedSlotCount > 0 && !context.transactionsSupported) {
    throw new AppError(503, 'Removing assigned slots requires a MongoDB replica set. Configure transaction support before removing this course.');
  }
  if (!course.canRemove) throw new AppError(409, course.blockingReasons.join(' '));
  return course;
};

const removeSelection = async (context, course, version, session = null) => {
  const { schedule, term } = context;
  const slots = context.slots.filter((slot) => String(slot.offeringId?.courseId).toLowerCase() === course.id);
  if (slots.length !== course.assignedSlotCount) throw changed();
  if (slots.length && !session) throw new AppError(503, 'Assigned-slot removal requires a MongoDB transaction');
  const pull = {
    ...(Array.isArray(schedule.courseIds) ? { courseIds: { $in: [
      new mongoose.Types.ObjectId(course.id), new RegExp(`^${course.id}$`, 'i'),
    ] } } : {}),
    ...(slots.length ? { slotIds: { $in: slots.flatMap(({ _id }) => [_id, new RegExp(`^${_id}$`, 'i')]) } } : {}),
  };
  const updatedAt = new Date();
  // Raw snapshots preserve malformed neighboring references instead of casting or replacing them.
  const result = await StudentSchedule.collection.updateOne({
    _id: schedule._id, status: 'Draft', __v: version,
    updatedAt: schedule.updatedAt === undefined ? { $exists: false } : { $eq: schedule.updatedAt },
    courseIds: schedule.courseIds === undefined ? { $exists: false } : { $eq: schedule.courseIds },
    slotIds: schedule.slotIds === undefined ? { $exists: false } : { $eq: schedule.slotIds },
    bachelorProject: { $eq: schedule.bachelorProject ?? null },
  }, { $pull: pull, $inc: { __v: 1 }, $set: { updatedAt } }, { session });
  if (result.matchedCount !== 1) throw changed();

  if (session) {
    const saved = await StudentSchedule.collection.findOne({ _id: schedule._id }, {
      session, projection: { courseIds: 1, slotIds: 1 },
    });
    if (!saved) throw changed();
    const selectedIds = Array.isArray(saved.courseIds) ? saved.courseIds : [];
    const slotIds = Array.isArray(saved.slotIds) ? saved.slotIds : [];
    if (selectedIds.some((id) => String(id).toLowerCase() === course.id) ||
        slotIds.some((id) => slots.some((slot) => String(slot._id) === String(id).toLowerCase()))) {
      throw new AppError(409, 'The course references could not be removed safely');
    }
    for (const slot of slots) {
      const released = await Slot.collection.updateOne({
        _id: slot._id, offeringId: { $eq: slot.offeringReference },
        assignedCount: slot.assignedCount, maxCapacity: slot.maxCapacity,
      }, { $inc: { assignedCount: -1 }, $set: { updatedAt: new Date() } }, { session });
      if (released.matchedCount !== 1) throw new AppError(409, 'An assigned slot changed. Reload courses before removing again.');
    }
    if (!advisingOpen(term)) throw new AppError(409, 'The advising period is closed');
  }
  return updatedAt;
};

export const removeStudentDraftCourse = (req, res) => withTermMutation(req.body.termId, async () => {
  try {
    const { termId, version } = req.body;
    const courseId = req.body.courseId.toLowerCase();
    const context = await loadAdvisingDraft(req.params.studentId, termId);
    const course = requireRemoval(context, courseId, version);
    if (course.assignedSlotCount > 0) {
      await StudentSchedule.db.transaction(async (session) => {
        const current = await loadAdvisingDraft(req.params.studentId, termId, { session, transactionsSupported: true });
        const selected = requireRemoval(current, courseId, version);
        await removeSelection(current, selected, version, session);
      }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary' });
    } else {
      const removedAt = await removeSelection(context, course, version);
      const updated = await loadAdvisingDraft(req.params.studentId, termId);
      const record = latestCourseRecords((updated.records ?? [])
        .filter(({ courseId: id }) => String(id).toLowerCase() === courseId)
        .map((record) => ({ ...record, courseId })))[0];
      const stillSelected = updated.view?.selectedCourses.some(({ id }) => id === courseId);
      if (!updated.schedule || !advisingOpen(updated.term) || stillSelected ||
          (record && !['current', 'passed'].includes(record.result) &&
            !(updated.removedCourseIds.includes(courseId) && ['failed', 'unattended'].includes(record.result)))) {
        const { schedule } = context;
        const expectedIds = schedule.courseIds.filter((id) => String(id).toLowerCase() !== courseId);
        const restored = await StudentSchedule.collection.updateOne({
          _id: schedule._id, status: 'Draft', __v: version + 1, updatedAt: removedAt,
          courseIds: { $eq: expectedIds },
          slotIds: schedule.slotIds === undefined ? { $exists: false } : { $eq: schedule.slotIds },
          bachelorProject: { $eq: schedule.bachelorProject ?? null },
        }, { $set: { courseIds: schedule.courseIds, updatedAt: new Date() }, $inc: { __v: 1 } });
        throw new AppError(409, restored.matchedCount === 1
          ? 'Removal rules changed while saving. The selection was restored; reload courses.'
          : 'Someone else changed this draft at the same time. Reload the page and check it before continuing.');
      }
      return res.json(updated.view);
    }
    const updated = await loadAdvisingDraft(req.params.studentId, termId);
    return res.json(updated.view);
  } catch (error) {
    if (error instanceof AppError) return res.status(error.statusCode).json({ message: error.message });
    if (error.code === 20) return res.status(503).json({ message: 'Assigned-slot removal requires a replica-set MongoDB deployment' });
    console.error('Could not remove draft course', error);
    return res.status(500).json({ message: 'Could not remove the course from the draft' });
  }
});
