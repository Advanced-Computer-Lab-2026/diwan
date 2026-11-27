import AcademicTerm from '../models/academic-term.js';
import Advisor from '../models/advisor.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Slot from '../models/slot.js';
import SlotChangeRequest from '../models/slot-change-request.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import StudentSchedule from '../models/student-schedule.js';
import Student from '../models/student.js';
import AppError from '../utils/app-error.js';
import { notifySlotChangeDecided, notifySlotChangeSubmitted, notifySlotChangeWithdrawn } from '../utils/notifications.js';
import { releaseSeats, takeSeats } from '../utils/seats.js';
import { findSessionClash } from '../utils/slot-clash.js';
import { pickCurrentTerm } from '../utils/schedule-view.js';
import { isDeadlineOpen } from '../validators/catalogue-validators.js';

const PAGE_SIZE = 25;
const STAFF_STUDENT_FIELDS = 'studentId fullName email advisorId';
const COURSE_SLOT_POPULATE = {
  path: 'offeringId',
  select: 'courseId termId isPublished',
  populate: { path: 'courseId', select: 'code name' },
};

const slotDto = (slot) => {
  if (!slot) return null;
  const course = slot.offeringId?.courseId;
  return {
    id: String(slot._id ?? slot),
    course: course ? { code: course.code, name: course.name } : null,
    type: slot.type,
    groupNumber: slot.groupNumber,
    lectureGroup: slot.lectureGroup ?? null,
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

const courseCodeOf = (slot) => slot?.offeringId?.courseId?.code ?? 'your course';
const groupLabel = (slot) => `${slot.type} group ${slot.groupNumber}`;

const populateRequestSlots = (query) => query
  .populate({
    path: 'currentSlotId',
    select: 'type groupNumber lectureGroup sessions offeringId',
    populate: {
      path: 'offeringId',
      select: 'courseId termId isPublished',
      populate: { path: 'courseId', select: 'code name' },
    },
  })
  .populate({
    path: 'replacementSlotId',
    select: 'type groupNumber lectureGroup sessions offeringId',
    populate: {
      path: 'offeringId',
      select: 'courseId termId isPublished',
      populate: { path: 'courseId', select: 'code name' },
    },
  });

const populateStaffRequest = (query) => populateRequestSlots(query).populate({
  path: 'studentId',
  select: STAFF_STUDENT_FIELDS,
  populate: { path: 'advisorId', select: 'fullName email' },
});

const staffRequestDto = (request) => ({
  ...requestDto(request),
  student: request.studentId ? {
    id: String(request.studentId._id),
    studentId: request.studentId.studentId,
    fullName: request.studentId.fullName,
    email: request.studentId.email,
  } : null,
  advisor: request.studentId?.advisorId ? {
    id: String(request.studentId.advisorId._id),
    fullName: request.studentId.advisorId.fullName,
    email: request.studentId.advisorId.email,
  } : null,
});

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const getSlotsForCourse = async (courseQuery) => {
  const courseIds = await Course.find(courseQuery).distinct('_id');
  if (!courseIds.length) return [];
  const offeringIds = await CourseOffering.find({ courseId: { $in: courseIds } }).distinct('_id');
  if (!offeringIds.length) return [];
  return Slot.find({ offeringId: { $in: offeringIds } }).distinct('_id');
};

const getFilterOptions = async (studentIds) => {
  const advisorIds = await Student.distinct('advisorId', {
    _id: { $in: studentIds },
    advisorId: { $ne: null },
  });
  const advisors = await Advisor.find({ _id: { $in: advisorIds } }).select('fullName').sort({ fullName: 1 }).lean();
  const requestSlotIds = await SlotChangeRequest.distinct('currentSlotId', { studentId: { $in: studentIds } });
  const slots = await Slot.find({ _id: { $in: requestSlotIds } })
    .select('offeringId')
    .populate(COURSE_SLOT_POPULATE)
    .lean();
  const courses = [...new Map(
    slots.map((slot) => slot.offeringId?.courseId).filter(Boolean).map((course) => [course.code, course.code]),
  ).keys()].sort();

  return {
    advisor: [
      { value: '', label: 'All advisors' },
      ...advisors.map((advisor) => ({ value: String(advisor._id), label: advisor.fullName })),
    ],
    course: [
      { value: '', label: 'All courses' },
      ...courses.map((code) => ({ value: code, label: code })),
    ],
  };
};

const scheduleClashes = (candidate, otherSlots) => otherSlots.flatMap((other) => {
  const pair = findSessionClash(candidate, other, false);
  if (!pair) return [];
  const course = other.offeringId?.courseId;
  const session = pair[1];
  return [`${course?.code ?? 'Course'} ${other.type} group ${other.groupNumber} (${session.day} ${session.startTime}-${session.endTime})`];
});

const replaceScheduleSlot = ({ studentId, termId, fromSlotId, toSlotId }) => StudentSchedule.findOneAndUpdate(
  {
    studentId,
    termId,
    status: 'Ready for Student Review',
    $and: [
      { slotIds: fromSlotId },
      { slotIds: { $ne: toSlotId } },
    ],
  },
  [{
    $set: {
      slotIds: {
        $concatArrays: [
          { $filter: { input: '$slotIds', as: 'slotId', cond: { $ne: ['$$slotId', fromSlotId] } } },
          [toSlotId],
        ],
      },
    },
  }],
  { updatePipeline: true, returnDocument: 'after' },
);

const loadSlot = (slotId) => Slot.findById(slotId).populate(COURSE_SLOT_POPULATE).lean();

const assertInScope = async (user, request) => {
  if (user.role !== 'advisor') return;
  const studentId = request.studentId?._id ?? request.studentId;
  const student = await Student.findById(studentId).select('advisorId').lean();
  if (!student) throw new AppError(404, 'Student not found');
  if (String(student.advisorId) !== String(user._id)) {
    throw new AppError(403, 'This request belongs to a student assigned to another advisor');
  }
};

// Reqs 43-45: Advisors see assigned students only; Coordinators can see all advising requests.
export const listSlotChangeRequests = async (req, res) => {
  const { q, status, advisor, course, from, to, page } = req.validated;
  const visibleStudentQuery = { studentType: 'Advising' };
  if (req.user.role === 'advisor') visibleStudentQuery.advisorId = req.user._id;
  const visibleStudentIds = await Student.find(visibleStudentQuery).distinct('_id');
  const filterStudentQuery = { _id: { $in: visibleStudentIds } };

  if (req.user.role === 'coordinator' && advisor) filterStudentQuery.advisorId = advisor;
  if (req.user.role === 'advisor' && advisor && String(advisor) !== String(req.user._id)) {
    filterStudentQuery._id = { $in: [] };
  }
  const studentIds = await Student.find(filterStudentQuery).distinct('_id');
  const filter = { studentId: { $in: studentIds } };
  const clauses = [];
  if (status) filter.status = status;
  if (from || to) {
    const bounds = {};
    if (from) bounds.$gte = from;
    if (to) {
      const endOfDay = new Date(to);
      if (endOfDay.getUTCHours() === 0 && endOfDay.getUTCMinutes() === 0 && endOfDay.getUTCSeconds() === 0) {
        endOfDay.setUTCHours(23, 59, 59, 999);
      }
      bounds.$lte = endOfDay;
    }
    filter.createdAt = bounds;
  }

  if (q) {
    const pattern = new RegExp(escapeRegex(q), 'i');
    const matchingStudentIds = await Student.find({
      _id: { $in: studentIds },
      $or: [{ studentId: pattern }, { fullName: pattern }],
    }).distinct('_id');
    const matchingSlotIds = await getSlotsForCourse({ code: pattern });
    clauses.push({
      $or: [
        { studentId: { $in: matchingStudentIds } },
        { currentSlotId: { $in: matchingSlotIds } },
        { replacementSlotId: { $in: matchingSlotIds } },
      ],
    });
  }

  if (course) {
    const matchingSlotIds = await getSlotsForCourse({ code: new RegExp(`^${escapeRegex(course)}$`, 'i') });
    clauses.push({ currentSlotId: { $in: matchingSlotIds } });
  }
  if (clauses.length) filter.$and = clauses;

  const [requests, total, filterOptions] = await Promise.all([
    populateStaffRequest(SlotChangeRequest.find(filter)
      .sort({ createdAt: -1, _id: 1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)).lean(),
    SlotChangeRequest.countDocuments(filter),
    getFilterOptions(visibleStudentIds),
  ]);

  return res.json({
    items: requests.map(staffRequestDto),
    total,
    page,
    pageSize: PAGE_SIZE,
    filterOptions,
  });
};

// Reqs 46-47: open a scoped request and compare eligible alternatives for its schedule.
export const getSlotChangeRequest = async (req, res) => {
  const request = await populateStaffRequest(SlotChangeRequest.findById(req.params.id)).lean();
  if (!request) throw new AppError(404, 'Slot-change request not found');
  await assertInScope(req.user, request);

  const currentSlot = request.currentSlotId;
  const schedule = await StudentSchedule.findOne({
    studentId: request.studentId._id,
    termId: request.termId,
  }).select('status slotIds').lean();
  const term = await AcademicTerm.findById(request.termId).select('advisingDeadline').lean();
  const scheduleReady = schedule?.status === 'Ready for Student Review'
    && currentSlot
    && schedule.slotIds.some((slotId) => String(slotId) === String(currentSlot._id));
  const withinDeadline = Boolean(term && isDeadlineOpen(term.advisingDeadline));
  const canReject = request.status === 'Pending' && withinDeadline;
  const canApprove = canReject && Boolean(scheduleReady);

  let alternatives = [];
  if (currentSlot?.offeringId?.isPublished
    && String(currentSlot.offeringId.termId) === String(request.termId)) {
    const sameComponent = currentSlot.type === 'Lecture'
      ? {}
      : { lectureGroup: currentSlot.lectureGroup ?? null };
    const candidateSlots = await Slot.find({
      offeringId: currentSlot.offeringId._id,
      type: currentSlot.type,
      _id: { $ne: currentSlot._id },
      ...sameComponent,
    }).populate(COURSE_SLOT_POPULATE).lean();
    const otherSlotIds = (schedule?.slotIds ?? []).filter((slotId) => String(slotId) !== String(currentSlot._id));
    const otherSlots = await Slot.find({ _id: { $in: otherSlotIds } }).populate(COURSE_SLOT_POPULATE).lean();

    alternatives = candidateSlots.map((slot) => ({
      ...slotDto(slot),
      remainingCapacity: slot.maxCapacity - slot.assignedCount,
      clashes: scheduleClashes(slot, otherSlots),
    }));
  }

  return res.json({
    request: staffRequestDto(request),
    scheduleStatus: schedule?.status ?? null,
    canReject,
    canApprove,
    alternatives,
  });
};

// Req 48: decide only a pending request and compensate schedule changes if the decision write fails.
export const decideSlotChangeRequest = async (req, res) => {
  const requestId = req.params.id;
  const { decision, replacementSlotId = null, responseNote = '' } = req.body;
  const existing = await populateStaffRequest(SlotChangeRequest.findById(requestId)).lean();
  if (!existing) throw new AppError(404, 'Slot-change request not found');
  await assertInScope(req.user, existing);
  if (existing.status !== 'Pending') throw new AppError(409, 'This request is no longer pending');

  const term = await AcademicTerm.findById(existing.termId).lean();
  if (!term) throw new AppError(404, 'The request term was not found');
  if (!isDeadlineOpen(term.advisingDeadline)) throw new AppError(409, 'The advising deadline has passed');

  if (decision === 'Rejected') {
    const rejected = await populateStaffRequest(SlotChangeRequest.findOneAndUpdate(
      { _id: requestId, status: 'Pending', decidedBy: null },
      { $set: { status: 'Rejected', decidedBy: req.user._id, decidedAt: new Date(), responseNote } },
      { returnDocument: 'after' },
    )).lean();
    if (!rejected) throw new AppError(409, 'This request is no longer pending');

    await StudentWorkflowEvent.create({
      studentId: rejected.studentId._id,
      termId: rejected.termId,
      scope: 'changeRequest',
      referenceId: String(rejected._id),
      state: 'Resolved',
    });
    // Req 117
    await notifySlotChangeDecided({
      student: rejected.studentId._id, decision: 'Rejected', courseCode: courseCodeOf(rejected.currentSlotId), responseNote, link: '/slot-change-requests',
    });
    return res.json({ request: staffRequestDto(rejected) });
  }

  const currentSlotId = existing.currentSlotId?._id;
  const schedule = await StudentSchedule.findOne({
    studentId: existing.studentId._id,
    termId: existing.termId,
  }).select('status slotIds').lean();
  if (schedule?.status !== 'Ready for Student Review'
    || !schedule.slotIds.some((slotId) => String(slotId) === String(currentSlotId))) {
    throw new AppError(409, 'The student schedule is no longer ready for this change');
  }

  const [currentSlot, replacementSlot] = await Promise.all([
    loadSlot(currentSlotId),
    loadSlot(replacementSlotId),
  ]);
  if (!currentSlot?.offeringId?.isPublished
    || String(currentSlot.offeringId.termId) !== String(existing.termId)) {
    throw new AppError(409, 'The requested group is no longer available');
  }
  if (!replacementSlot?.offeringId?.isPublished
    || String(replacementSlot.offeringId.termId) !== String(existing.termId)
    || String(replacementSlot.offeringId._id) !== String(currentSlot.offeringId._id)
    || replacementSlot.type !== currentSlot.type
    || (currentSlot.type !== 'Lecture' && replacementSlot.lectureGroup !== currentSlot.lectureGroup)) {
    throw new AppError(400, 'Choose an available group for the same course component');
  }

  const otherSlotIds = schedule.slotIds.filter((slotId) => String(slotId) !== String(currentSlotId));
  const otherSlots = await Slot.find({ _id: { $in: otherSlotIds } }).populate(COURSE_SLOT_POPULATE).lean();
  const clashes = scheduleClashes(replacementSlot, otherSlots);
  if (clashes.length) throw new AppError(409, `That group clashes with ${clashes.join('; ')}`);

  const fullSlotId = await takeSeats([replacementSlot._id]);
  if (fullSlotId) throw new AppError(409, 'That group no longer has an available seat');

  const updatedSchedule = await replaceScheduleSlot({
    studentId: existing.studentId._id,
    termId: existing.termId,
    fromSlotId: currentSlot._id,
    toSlotId: replacementSlot._id,
  });
  if (!updatedSchedule) {
    await releaseSeats([replacementSlot._id]);
    throw new AppError(409, 'The schedule changed before this request could be approved');
  }

  let approved;
  try {
    approved = await populateStaffRequest(SlotChangeRequest.findOneAndUpdate(
      { _id: requestId, status: 'Pending', decidedBy: null },
      {
        $set: {
          status: 'Approved',
          replacementSlotId: replacementSlot._id,
          responseNote,
          decidedBy: req.user._id,
          decidedAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    )).lean();
  } catch (error) {
    const restored = await replaceScheduleSlot({
      studentId: existing.studentId._id,
      termId: existing.termId,
      fromSlotId: replacementSlot._id,
      toSlotId: currentSlot._id,
    });
    await releaseSeats([replacementSlot._id]);
    if (!restored) throw new AppError(500, 'The schedule could not be restored after the decision failed');
    throw error;
  }

  if (!approved) {
    const restored = await replaceScheduleSlot({
      studentId: existing.studentId._id,
      termId: existing.termId,
      fromSlotId: replacementSlot._id,
      toSlotId: currentSlot._id,
    });
    await releaseSeats([replacementSlot._id]);
    if (!restored) throw new AppError(500, 'The schedule could not be restored after the request changed');
    throw new AppError(409, 'This request is no longer pending');
  }

  await releaseSeats([currentSlot._id]);
  await StudentWorkflowEvent.create({
    studentId: approved.studentId._id,
    termId: approved.termId,
    scope: 'changeRequest',
    referenceId: String(approved._id),
    state: 'Resolved',
  });
  // Req 117
  await notifySlotChangeDecided({
    student: approved.studentId._id,
    decision: 'Approved',
    courseCode: courseCodeOf(currentSlot),
    replacement: groupLabel(replacementSlot),
    responseNote,
    link: '/slot-change-requests',
  });
  return res.json({ request: staffRequestDto(approved) });
};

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

  const populatedRequest = await populateRequestSlots(SlotChangeRequest.findById(request._id)).lean();
  // Req 119: the assigned advisor, who decides it
  await notifySlotChangeSubmitted({
    student: student._id, courseCode: courseCodeOf(populatedRequest.currentSlotId), link: `/slot-change-requests/${request._id}`,
  });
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
  // Req 119: the student's confirmation and the assigned advisor's update
  await notifySlotChangeWithdrawn({
    student: req.user._id, courseCode: courseCodeOf(request.currentSlotId), link: `/slot-change-requests/${request._id}`,
  });

  return res.json({ request: requestDto(request) });
};
