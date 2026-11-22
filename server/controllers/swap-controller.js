import AcademicTerm from '../models/academic-term.js';
import ScheduleTemplate from '../models/schedule-template.js';
import Slot from '../models/slot.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import SwapRequest from '../models/swap-request.js';
import AppError from '../utils/app-error.js';
import { notifySwapCompleted, notifySwapExpired, notifySwapRequestOpened } from '../utils/notifications.js';
import { buildScheduleView, pickCurrentTerm } from '../utils/schedule-view.js';
import { closedRequestReason, courseCodeKey, findSwapCompletionProblem } from '../utils/swap-requests.js';
import { isDeadlineOpen } from '../validators/catalogue-validators.js';

const GROUP_FIELDS = 'major semester lectureGroup tutorialGroup';

// The slots with their course and instructors, as buildScheduleView needs them
const findSlots = (slotIds) => Slot.find({ _id: { $in: slotIds } })
  .populate({
    path: 'offeringId',
    select: 'courseId instructorIds',
    populate: [
      { path: 'courseId', select: 'code name creditHours' },
      { path: 'instructorIds', select: 'fullName' },
    ],
  })
  .lean();

// A schedule's course codes as one sorted string, e.g. "CSEN 501,MATH 501"
const courseCodes = (slots) => courseCodeKey(slots.map((slot) => slot.offeringId.courseId.code));

const slotsOf = (slotIds, slotsById) => slotIds.map((id) => slotsById.get(String(id))).filter(Boolean);


const groupDto = (template) => (template?._id
  ? { id: String(template._id), major: template.major, semester: template.semester, lectureGroup: template.lectureGroup, tutorialGroup: template.tutorialGroup }
  : null);

// The weekly schedule parts of buildScheduleView, without the student it belongs to
const scheduleDto = (term, schedule, slots) => {
  const { courses, calendar, daysOff, totalCreditHours } = buildScheduleView({ student: {}, term, schedule, slots });
  return { courses, calendar, daysOff, totalCreditHours };
};

const termDto = (term) => (term?._id ? { id: String(term._id), season: term.season, academicYear: term.academicYear } : null);

// Req 38: the student's own requests and the ones they completed; the other student is never named
const swapRequestDto = (request, viewerId) => ({
  id: String(request._id),
  status: request.status,
  submittedByYou: String(request.studentId) === String(viewerId),
  term: termDto(request.termId),
  currentGroup: groupDto(request.currentTemplateId),
  desiredGroups: request.desiredTemplateIds.map(groupDto).filter(Boolean),
  completedGroup: groupDto(request.completedTemplateId),
  createdAt: request.createdAt,
  completedAt: request.completedAt,
  closedAt: request.closedAt,
});

const populateGroups = (query) => query
  .populate('termId', 'season academicYear')
  .populate('currentTemplateId', GROUP_FIELDS)
  .populate('desiredTemplateIds', GROUP_FIELDS)
  .populate('completedTemplateId', GROUP_FIELDS);

const assertNormalStudent = (student) => {
  if (student.studentType !== 'Normal') throw new AppError(403, 'Only normal students can swap their group');
};

const loadCurrentTerm = async () => pickCurrentTerm(await AcademicTerm.find().lean());

const findProcessedSchedule = (studentId, termId) =>
  StudentSchedule.findOne({ studentId, termId, status: 'Processed', templateId: { $ne: null } }).lean();

// Req 34: published groups in the same term with exactly the same courses, each with its slots
const loadEligibleGroups = async (term, schedule) => {
  const myCodes = courseCodes(await findSlots(schedule.slotIds));
  const templates = await ScheduleTemplate.find({ termId: term._id, isPublished: true, _id: { $ne: schedule.templateId } })
    .sort({ major: 1, semester: 1, lectureGroup: 1, tutorialGroup: 1 })
    .lean();
  const slotsById = new Map((await findSlots(templates.flatMap((template) => template.slotIds))).map((slot) => [String(slot._id), slot]));
  return templates
    .map((template) => ({ template, slots: slotsOf(template.slotIds, slotsById) }))
    // Skip a template whose groups were deleted (it needs an update first) or whose courses differ
    .filter(({ template, slots }) => slots.length === template.slotIds.length && courseCodes(slots) === myCodes);
};

// Req 36, 117: the students who may complete a new request: a processed schedule this term in one of
// the desired groups, with exactly the requester's course-code set
const findSwapAudience = async (request, requesterSchedule) => {
  const schedules = await StudentSchedule.find({
    termId: request.termId, status: 'Processed', templateId: { $in: request.desiredTemplateIds }, studentId: { $ne: request.studentId },
  }).select('studentId slotIds').lean();
  const slotsById = new Map((await findSlots([...requesterSchedule.slotIds, ...schedules.flatMap((s) => s.slotIds)]))
    .map((slot) => [String(slot._id), slot]));
  const requesterCodes = courseCodes(slotsOf(requesterSchedule.slotIds, slotsById));
  return schedules
    .filter((s) => s.slotIds.length > 0 && courseCodes(slotsOf(s.slotIds, slotsById)) === requesterCodes)
    .map((s) => s.studentId);
};

// Req 38: an open request becomes Expired once its term's swap deadline day has passed
const expireSwapRequests = async () => {
  const terms = await AcademicTerm.find({}, 'swapDeadline').lean();
  const closedTermIds = terms.filter((term) => !isDeadlineOpen(term.swapDeadline)).map((term) => term._id);
  if (closedTermIds.length === 0) return;
  const overdue = await SwapRequest.find({ termId: { $in: closedTermIds }, status: 'Open' }, '_id').lean();
  for (const { _id } of overdue) {
    const expired = await SwapRequest.findOneAndUpdate(
      { _id, status: 'Open' },
      { $set: { status: 'Expired', closedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!expired) continue;
    await StudentWorkflowEvent.create({
      studentId: expired.studentId, termId: expired.termId, scope: 'swap', referenceId: String(expired._id), state: 'Expired',
    });
    await notifySwapExpired({ student: expired.studentId });
  }
};

// GET /api/swaps/eligible-groups (req 34): the groups (Group 1 · Tutorial 8) a normal student can swap into,
// i.e. published groups in the same term with exactly the same courses, each with its full weekly schedule
export const getEligibleGroups = async (req, res) => {
  const student = req.user;
  if (student.studentType !== 'Normal') {
    return res.status(403).json({ message: 'Only normal students can swap their group' });
  }

  const term = await loadCurrentTerm();
  if (!term) return res.status(404).json({ message: 'There is no current academic term' });
  const termName = `${term.season} ${term.academicYear}`;

  const schedule = await StudentSchedule.findOne({ studentId: student._id, termId: term._id, status: 'Processed' })
    .populate('templateId', GROUP_FIELDS)
    .lean();
  if (!schedule?.templateId) {
    return res.status(404).json({ message: `You are not in a group for ${termName} yet` });
  }

  const eligible = await loadEligibleGroups(term, { ...schedule, templateId: schedule.templateId._id });
  const groups = eligible.map(({ template, slots }) => {
    const { major, semester, lectureGroup, tutorialGroup } = template;
    return { id: template._id, major, semester, lectureGroup, tutorialGroup, ...scheduleDto(term, template, slots) };
  });

  const { major, semester, lectureGroup, tutorialGroup } = schedule.templateId;
  return res.json({
    term: termDto(term),
    currentGroup: { major, semester, lectureGroup, tutorialGroup },
    // Req 35: the current schedule comes from the processed record, so the page can show what a swap changes
    currentSchedule: scheduleDto(term, schedule, await findSlots(schedule.slotIds)),
    // Req 35: the swap deadline the student must submit and complete requests by
    swapDeadline: term.swapDeadline,
    swapOpen: isDeadlineOpen(term.swapDeadline),
    groups,
  });
};

// GET /api/swaps/me (req 38)
export const getMySwapRequests = async (req, res) => {
  assertNormalStudent(req.user);
  await expireSwapRequests();
  const items = await populateGroups(
    SwapRequest.find({ $or: [{ studentId: req.user._id }, { completedBy: req.user._id }] }).sort({ createdAt: -1, _id: 1 }),
  ).lean();
  return res.json({ items: items.map((item) => swapRequestDto(item, req.user._id)) });
};

// POST /api/swaps/me (req 35): the current group and schedule come from the processed record
export const createSwapRequest = async (req, res) => {
  const student = req.user;
  assertNormalStudent(student);
  await expireSwapRequests();

  const term = await loadCurrentTerm();
  if (!term) throw new AppError(404, 'There is no current academic term');
  if (!isDeadlineOpen(term.swapDeadline)) throw new AppError(409, 'The swap deadline has passed');
  const schedule = await findProcessedSchedule(student._id, term._id);
  if (!schedule) throw new AppError(409, 'You need a processed group schedule to request a swap');
  if (await SwapRequest.exists({ studentId: student._id, status: 'Open' })) {
    throw new AppError(409, 'You already have an open swap request. Withdraw it before submitting another one');
  }

  const eligibleIds = new Set((await loadEligibleGroups(term, schedule)).map(({ template }) => String(template._id)));
  if (!req.body.desiredTemplateIds.every((id) => eligibleIds.has(id))) {
    throw new AppError(400, 'Choose only groups listed as eligible for your swap');
  }

  let request;
  try {
    request = await SwapRequest.create({
      studentId: student._id, termId: term._id, currentTemplateId: schedule.templateId, desiredTemplateIds: req.body.desiredTemplateIds,
    });
  } catch (error) {
    // Req 35: the unique index stops a second open request submitted at the same moment
    if (error?.code === 11000) throw new AppError(409, 'You already have an open swap request. Withdraw it before submitting another one');
    throw error;
  }
  await StudentWorkflowEvent.create({
    studentId: student._id, termId: term._id, scope: 'swap', referenceId: String(request._id), state: 'Open',
  });
  // Req 117: the requester and every student who can now see it (req 36) are told
  await notifySwapRequestOpened({ requester: student._id, eligibleStudents: await findSwapAudience(request, schedule) });

  const created = await populateGroups(SwapRequest.findById(request._id)).lean();
  return res.status(201).json({ swapRequest: swapRequestDto(created, student._id) });
};

// PATCH /api/swaps/me/:id/withdraw (req 39): only the owner, only while Open
export const withdrawSwapRequest = async (req, res) => {
  assertNormalStudent(req.user);
  await expireSwapRequests();
  const existing = await SwapRequest.findById(req.params.id, 'studentId').lean();
  if (!existing) throw new AppError(404, 'Swap request not found');
  if (String(existing.studentId) !== String(req.user._id)) throw new AppError(403, 'You can withdraw only your own swap requests');

  const request = await SwapRequest.findOneAndUpdate(
    { _id: req.params.id, studentId: req.user._id, status: 'Open' },
    { $set: { status: 'Withdrawn', closedAt: new Date() } },
    { returnDocument: 'after' },
  );
  // Req 39: say why, e.g. another student completed it after this page was loaded
  if (!request) throw new AppError(409, closedRequestReason((await SwapRequest.findById(req.params.id, 'status').lean())?.status));

  await StudentWorkflowEvent.create({
    studentId: req.user._id, termId: request.termId, scope: 'swap', referenceId: String(request._id), state: 'Withdrawn',
  });
  const withdrawn = await populateGroups(SwapRequest.findById(request._id)).lean();
  return res.json({ swapRequest: swapRequestDto(withdrawn, req.user._id) });
};

// GET /api/swaps/open (req 36): open requests the student could complete, without the requester's identity
export const listOpenSwapRequests = async (req, res) => {
  const student = req.user;
  assertNormalStudent(student);
  await expireSwapRequests();

  const term = await loadCurrentTerm();
  const mySchedule = term && await findProcessedSchedule(student._id, term._id);
  if (!mySchedule) return res.json({ items: [] });

  const requests = await SwapRequest.find({
    termId: term._id, status: 'Open', desiredTemplateIds: mySchedule.templateId, studentId: { $ne: student._id },
  })
    .sort({ createdAt: -1, _id: -1 })
    .populate('currentTemplateId', GROUP_FIELDS)
    .populate('desiredTemplateIds', GROUP_FIELDS)
    .lean();
  const schedules = await StudentSchedule.find({ termId: term._id, studentId: { $in: requests.map((request) => request.studentId) } }).lean();
  const scheduleByStudent = new Map(schedules.map((schedule) => [String(schedule.studentId), schedule]));
  const slots = await findSlots([...mySchedule.slotIds, ...schedules.flatMap((schedule) => schedule.slotIds)]);
  const slotsById = new Map(slots.map((slot) => [String(slot._id), slot]));
  const myCodes = slotsOf(mySchedule.slotIds, slotsById).map((slot) => slot.offeringId.courseId.code);
  const deadlineOpen = isDeadlineOpen(term.swapDeadline);

  const items = [];
  for (const request of requests) {
    const requesterSchedule = scheduleByStudent.get(String(request.studentId));
    const requesterSlots = requesterSchedule ? slotsOf(requesterSchedule.slotIds, slotsById) : [];
    const problem = findSwapCompletionProblem({
      deadlineOpen,
      request,
      requesterSchedule,
      completerSchedule: mySchedule,
      requesterCodes: requesterSlots.map((slot) => slot.offeringId.courseId.code),
      completerCodes: myCodes,
    });
    if (problem) continue;
    items.push({
      id: String(request._id),
      status: request.status,
      currentGroup: { ...groupDto(request.currentTemplateId), ...scheduleDto(term, requesterSchedule, requesterSlots) },
      desiredGroups: request.desiredTemplateIds.map(groupDto).filter(Boolean),
      createdAt: request.createdAt,
    });
  }
  return res.json({ items });
};

// Puts a claimed request back to Open when the swap could not be applied
const reopenSwapRequest = (id, completerId) => SwapRequest.updateOne(
  { _id: id, status: 'Completed', completedBy: completerId },
  { $set: { status: 'Open', completedBy: null, completedTemplateId: null, completedAt: null, closedAt: null } },
);

// Moves a processed schedule from one group to another only if it still holds exactly the expected group and slots
const moveSchedule = (schedule, from, to) => StudentSchedule.findOneAndUpdate(
  { _id: schedule._id, status: 'Processed', templateId: from.templateId, slotIds: from.slotIds },
  { $set: { templateId: to.templateId, slotIds: to.slotIds } },
  { returnDocument: 'after' },
);

// PATCH /api/swaps/:id/complete (req 37): revalidate everything, then exchange both whole schedules or nothing
export const completeSwapRequest = async (req, res) => {
  const student = req.user;
  assertNormalStudent(student);
  await expireSwapRequests();

  const request = await SwapRequest.findById(req.params.id).lean();
  if (!request) throw new AppError(404, 'Swap request not found');
  if (String(request.studentId) === String(student._id)) throw new AppError(403, 'You cannot complete your own swap request');
  const term = await loadCurrentTerm();
  if (!term || String(term._id) !== String(request.termId)) throw new AppError(409, 'This swap request is not for the current term');
  // Req 35, 37: a student with their own open request must withdraw it first, so it never offers a group they left
  if (await SwapRequest.exists({ studentId: student._id, status: 'Open' })) {
    throw new AppError(409, 'Withdraw your own open swap request before completing another one');
  }

  const [completerSchedule, requesterSchedule] = await Promise.all([
    StudentSchedule.findOne({ studentId: student._id, termId: request.termId }).lean(),
    StudentSchedule.findOne({ studentId: request.studentId, termId: request.termId }).lean(),
  ]);
  const slots = await findSlots([...(completerSchedule?.slotIds ?? []), ...(requesterSchedule?.slotIds ?? [])]);
  const slotsById = new Map(slots.map((slot) => [String(slot._id), slot]));
  const codesOf = (schedule) => (schedule ? slotsOf(schedule.slotIds, slotsById).map((slot) => slot.offeringId.courseId.code) : null);
  const problem = findSwapCompletionProblem({
    deadlineOpen: isDeadlineOpen(term.swapDeadline),
    request,
    requesterSchedule,
    completerSchedule,
    requesterCodes: codesOf(requesterSchedule),
    completerCodes: codesOf(completerSchedule),
  });
  if (problem) throw new AppError(409, problem);

  // Only the first valid completion claims the request
  const now = new Date();
  const claimed = await SwapRequest.findOneAndUpdate(
    { _id: request._id, status: 'Open' },
    { $set: { status: 'Completed', completedBy: student._id, completedTemplateId: completerSchedule.templateId, completedAt: now, closedAt: now } },
    { returnDocument: 'after' },
  );
  if (!claimed) throw new AppError(409, closedRequestReason((await SwapRequest.findById(request._id, 'status').lean())?.status));

  // Both students exchange every slot, so each group keeps the same number of students: seats are unchanged
  const movedCompleter = await moveSchedule(completerSchedule, completerSchedule, requesterSchedule);
  if (!movedCompleter) {
    await reopenSwapRequest(request._id, student._id);
    throw new AppError(409, 'Your schedule changed while the swap was running. Please try again');
  }
  const movedRequester = await moveSchedule(requesterSchedule, requesterSchedule, completerSchedule);
  if (!movedRequester) {
    await moveSchedule(completerSchedule, requesterSchedule, completerSchedule);
    await reopenSwapRequest(request._id, student._id);
    throw new AppError(409, 'The other student\'s schedule changed while the swap was running. Please try again');
  }

  await StudentWorkflowEvent.create([
    { studentId: request.studentId, termId: request.termId, scope: 'swap', referenceId: String(request._id), state: 'Completed' },
    { studentId: student._id, termId: request.termId, scope: 'swap', referenceId: String(request._id), state: 'Completed' },
  ]);
  const completed = await populateGroups(SwapRequest.findById(request._id)).lean();
  // Req 117: both students are told their own new group only
  await notifySwapCompleted({
    requester: request.studentId, requesterNewGroup: completed.completedTemplateId,
    completer: student._id, completerNewGroup: completed.currentTemplateId, termId: request.termId,
  });

  return res.json({ swapRequest: swapRequestDto(completed, student._id) });
};
