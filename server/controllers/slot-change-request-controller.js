import AcademicTerm from '../models/academic-term.js';
import Slot from '../models/slot.js';
import SlotChangeRequest from '../models/slot-change-request.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import StudentSchedule from '../models/student-schedule.js';
import AppError from '../utils/app-error.js';
import { notify } from '../utils/notify.js';
import { pickCurrentTerm } from '../utils/schedule-view.js';
import { isDeadlineOpen } from '../validators/catalogue-validators.js';

const slotDto = (slot) => {
  if (!slot) return null;
  const course = slot.offeringId?.courseId;
  return {
    id: String(slot._id ?? slot),
    course: course ? { code: course.code, name: course.name } : null,
    type: slot.type,
    groupNumber: slot.groupNumber,
    sessions: slot.sessions?.map(({ day, startTime, endTime, room }) => ({ day, startTime, endTime, room })) ?? [],
  };
};

const requestDto = (request) => ({
  id: String(request._id),
  termId: String(request.termId),
  currentSlotId: String(request.currentSlotId?._id ?? request.currentSlotId),
  currentSlot: slotDto(request.currentSlotId),
  replacementSlotId: request.replacementSlotId
    ? String(request.replacementSlotId._id ?? request.replacementSlotId)
    : null,
  replacementSlot: slotDto(request.replacementSlotId),
  note: request.note,
  status: request.status,
  responseNote: request.responseNote,
  decidedAt: request.decidedAt,
  createdAt: request.createdAt,
});

const populateRequestSlots = (query) => query
  .populate({
    path: 'currentSlotId',
    select: 'type groupNumber sessions offeringId',
    populate: {
      path: 'offeringId',
      select: 'courseId',
      populate: { path: 'courseId', select: 'code name' },
    },
  })
  .populate({
    path: 'replacementSlotId',
    select: 'type groupNumber sessions offeringId',
    populate: {
      path: 'offeringId',
      select: 'courseId',
      populate: { path: 'courseId', select: 'code name' },
    },
  });

// Req 41
export const getMySlotChangeRequests = async (req, res) => {
  if (req.user.studentType !== 'Advising') {
    throw new AppError(403, 'Only advising students can view slot-change requests');
  }

  const requests = await populateRequestSlots(
    SlotChangeRequest.find({ studentId: req.user._id }).sort({ createdAt: -1, _id: 1 }),
  ).lean();

  return res.json({ items: requests.map(requestDto) });
};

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

  await StudentWorkflowEvent.create({
    studentId: student._id,
    termId: term._id,
    scope: 'changeRequest',
    referenceId: String(request._id),
    state: 'Pending',
  });

  if (student.advisorId) {
    await notify(
      student.advisorId,
      `${student.fullName} (${student.studentId}) requested a slot change.`,
    );
  }

  const populatedRequest = await populateRequestSlots(SlotChangeRequest.findById(request._id)).lean();
  return res.status(201).json({ request: requestDto(populatedRequest) });
};

// Req 42: only the owner may withdraw a request that is still pending
export const withdrawSlotChangeRequest = async (req, res) => {
  if (req.user.studentType !== 'Advising') {
    throw new AppError(403, 'Only advising students can withdraw slot-change requests');
  }

  const existing = await SlotChangeRequest.findById(req.validated.id).select('studentId').lean();
  if (!existing) throw new AppError(404, 'Slot-change request not found');
  if (String(existing.studentId) !== String(req.user._id)) {
    throw new AppError(403, 'This request belongs to another student');
  }

  const request = await populateRequestSlots(
    SlotChangeRequest.findOneAndUpdate(
      { _id: req.validated.id, studentId: req.user._id, status: 'Pending' },
      { $set: { status: 'Withdrawn' } },
      { returnDocument: 'after' },
    ),
  ).lean();
  if (!request) throw new AppError(409, 'Only a pending request can be withdrawn');

  await StudentWorkflowEvent.create({
    studentId: req.user._id,
    termId: request.termId,
    scope: 'changeRequest',
    referenceId: String(request._id),
    state: 'Resolved',
  });
  await notify(req.user._id, 'Your slot-change request was withdrawn.');

  return res.json({ request: requestDto(request) });
};
