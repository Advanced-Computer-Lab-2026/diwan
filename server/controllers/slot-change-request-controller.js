import AcademicTerm from '../models/academic-term.js';
import Slot from '../models/slot.js';
import SlotChangeRequest from '../models/slot-change-request.js';
import StudentSchedule from '../models/student-schedule.js';
import AppError from '../utils/app-error.js';
import { notify } from '../utils/notify.js';
import { pickCurrentTerm } from '../utils/schedule-view.js';
import { isDeadlineOpen } from '../validators/catalogue-validators.js';

const requestDto = (request) => ({
  id: String(request._id),
  termId: String(request.termId),
  currentSlotId: String(request.currentSlotId),
  note: request.note,
  status: request.status,
  createdAt: request.createdAt,
});

// Req 40: only while the schedule is review-ready and the advising deadline is open
export const createSlotChangeRequest = async (req, res) => {
  const student = req.user;
  if (student.studentType !== 'Advising') {
    throw new AppError(403, 'Only advising students can request a slot change');
  }

  const term = pickCurrentTerm(await AcademicTerm.find().lean());
  if (!term) throw new AppError(404, 'There is no current academic term');
  if (!isDeadlineOpen(term.advisingDeadline)) {
    throw new AppError(409, 'The advising deadline has passed');
  }

  const schedule = await StudentSchedule.findOne({ studentId: student._id, termId: term._id })
    .select('status slotIds')
    .lean();
  if (schedule?.status !== 'Ready for Student Review') {
    throw new AppError(409, 'You can request a change only while your schedule is ready for review');
  }

  const { currentSlotId, note } = req.validated;
  if (!schedule.slotIds.some((slotId) => String(slotId) === currentSlotId)) {
    throw new AppError(400, 'Choose a group that is in your schedule');
  }

  const slot = await Slot.findById(currentSlotId)
    .populate({ path: 'offeringId', select: 'termId isPublished' })
    .lean();
  if (!slot || !slot.offeringId
    || String(slot.offeringId.termId) !== String(term._id)
    || !slot.offeringId.isPublished) {
    throw new AppError(409, 'That group is no longer available for a slot-change request');
  }

  const request = await SlotChangeRequest.create({
    studentId: student._id,
    termId: term._id,
    currentSlotId,
    note,
  });

  if (student.advisorId) {
    await notify(
      student.advisorId,
      `${student.fullName} (${student.studentId}) requested a slot change.`,
    );
  }

  return res.status(201).json({ request: requestDto(request) });
};
