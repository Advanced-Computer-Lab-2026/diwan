import AcademicRecord from '../models/academic-record.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import ExtraHoursRequest from '../models/extra-hours-request.js';
import MandatoryCourseRemoval from '../models/mandatory-course-removal.js';
import Slot from '../models/slot.js';
import SlotChangeRequest from '../models/slot-change-request.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import User from '../models/user.js';
import AppError from '../utils/app-error.js';
import { getAllowance } from '../utils/credit-hours.js';
import { PAYABLE_SETTLEMENT_STATUSES, getActivatedExtraHours } from '../utils/extra-hours-activation.js';
import { loadMandatoryCourses } from '../utils/mandatory-course-removals.js';
import { notify } from '../utils/notify.js';
import { recordScheduleActivity } from '../utils/schedule-activity.js';
import { findProcessBlockers, hasBlockingIssues, validateAdvisingSchedule } from '../utils/schedule-validation.js';
import { advisingTerm } from '../utils/scheduling-preferences.js';
import { loadOfferedCourseIds, loadStudent } from './advising-schedule-controller.js';

const COURSE_FIELDS = 'code name creditHours lectureHours tutorialHours labHours prerequisites';
const CHANGED_MESSAGE = 'This schedule was changed by someone else. Reload it and try again';

// The schedule the lifecycle acts on: the student's draft for the term open for advising, like the builder (req 62)
const loadSchedule = async (user, studentId) => {
  const student = await loadStudent(user, studentId);
  const term = await advisingTerm();
  if (!term) throw new AppError(409, 'The advising period is closed');
  const schedule = await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).lean();
  if (!schedule) throw new AppError(404, 'This student has no schedule for this term yet');
  return { student, term, schedule };
};

// Req 79: loads everything the validation rules need and returns every issue
const validate = async (student, term, schedule) => {
  const courseIds = schedule.courseIds.map(String);
  const slots = await Slot.find({ _id: { $in: schedule.slotIds } })
    .select('offeringId type groupNumber lectureGroup sessions assignedCount maxCapacity').lean();
  const offerings = await CourseOffering.find({
    termId: term._id,
    $or: [{ courseId: { $in: courseIds } }, { _id: { $in: slots.map((slot) => slot.offeringId) } }],
  }).select('courseId isPublished').lean();
  const offeringSlots = await Slot.find({ offeringId: { $in: offerings.map((offering) => offering._id) } }).select('offeringId type').lean();
  const offeredSlotTypes = new Map();
  for (const { offeringId, type } of offeringSlots) {
    if (!offeredSlotTypes.has(String(offeringId))) offeredSlotTypes.set(String(offeringId), new Set());
    offeredSlotTypes.get(String(offeringId)).add(type);
  }
  const courses = await Course.find({ _id: { $in: [...courseIds, ...offerings.map((offering) => offering.courseId)] } }).select(COURSE_FIELDS).lean();
  const prerequisites = await Course.find({ _id: { $in: courses.flatMap((course) => course.prerequisites) } }).select('code').lean();
  const candidates = await loadMandatoryCourses(student, term);
  const offeredIds = await loadOfferedCourseIds(term, candidates);
  const [passedCourseIds, extraHours] = await Promise.all([
    AcademicRecord.find({ studentId: student._id, result: 'passed' }).distinct('courseId'),
    ExtraHoursRequest.find({ studentId: student._id, termId: term._id }).select('status settlementStatus courses').lean(),
  ]);

  return validateAdvisingSchedule({
    courseIds,
    slots,
    courses: courses.filter((course) => courseIds.includes(String(course._id))),
    offerings: offerings.map((offering) => ({ id: offering._id, courseId: offering.courseId, isPublished: offering.isPublished })),
    offeredSlotTypes,
    passedCourseIds,
    codeOf: new Map([...courses, ...prerequisites].map((course) => [String(course._id), course.code])),
    mandatory: candidates.map(({ course }) => ({ course, isOffered: offeredIds.includes(course.id) })),
    allowance: getAllowance(student),
    activatedExtraHours: getActivatedExtraHours(extraHours).creditHours,
  });
};

// Req 81: pending requests and unresolved payment choices that must be settled before processing
const loadProcessBlockers = async (student, term) => {
  const filter = { studentId: student._id, termId: term._id };
  const [pendingSlotChanges, pendingExtraHours, pendingRemovals, awaitingPaymentChoices] = await Promise.all([
    SlotChangeRequest.countDocuments({ ...filter, status: 'Pending' }),
    ExtraHoursRequest.countDocuments({ ...filter, status: 'Pending' }),
    MandatoryCourseRemoval.countDocuments({ ...filter, status: 'Pending' }),
    ExtraHoursRequest.countDocuments({ ...filter, status: 'Approved', settlementStatus: { $in: PAYABLE_SETTLEMENT_STATUSES } }),
  ]);
  return findProcessBlockers({ pendingSlotChanges, pendingApprovals: pendingExtraHours + pendingRemovals, awaitingPaymentChoices });
};

const lifecycleDto = async (schedule, issues, processBlockers) => {
  const people = await User.find({ _id: { $in: schedule.reopenHistory?.map((entry) => entry.reopenedBy) ?? [] } }).select('fullName').lean();
  const nameOf = new Map(people.map((person) => [String(person._id), person.fullName]));
  const blocking = hasBlockingIssues(issues);
  return {
    status: schedule.status,
    issues,
    blockingCount: issues.filter((issue) => issue.blocking).length,
    processBlockers,
    canMarkReady: schedule.status === 'Draft' && !blocking,
    canProcess: schedule.status === 'Ready for Student Review' && !blocking && processBlockers.length === 0,
    canReopen: schedule.status === 'Processed',
    reopenHistory: (schedule.reopenHistory ?? []).map((entry) => ({
      reason: entry.reason,
      reopenedBy: nameOf.get(String(entry.reopenedBy)) ?? 'Not available',
      reopenedAt: entry.reopenedAt,
    })).reverse(),
    updatedAt: schedule.updatedAt,
  };
};

const respond = async (res, student, term, schedule) => {
  const [issues, processBlockers] = await Promise.all([validate(student, term, schedule), loadProcessBlockers(student, term)]);
  return res.json({ lifecycle: await lifecycleDto(schedule, issues, processBlockers) });
};

// Moves the schedule only if nobody changed its status, courses or slots since it was validated
const moveSchedule = (schedule, from, update) => StudentSchedule.findOneAndUpdate(
  { _id: schedule._id, status: from, courseIds: schedule.courseIds, slotIds: schedule.slotIds },
  update,
  { returnDocument: 'after' },
).lean();

const blockingError = (issues) => new AppError(409, 'Fix the blocking validation issues first', {
  code: 'VALIDATION_ISSUES',
  details: issues.filter((issue) => issue.blocking).map((issue) => ({ path: issue.category, message: issue.message })),
});

// GET /api/advising-schedules/:studentId/lifecycle (req 79): every validation issue and what each action needs
export const getScheduleLifecycle = async (req, res) => {
  const { student, term, schedule } = await loadSchedule(req.user, req.params.studentId);
  return respond(res, student, term, schedule);
};

// PATCH /api/advising-schedules/:studentId/ready (req 80): only a complete draft with no blocking issue
export const markScheduleReady = async (req, res) => {
  const { student, term, schedule } = await loadSchedule(req.user, req.params.studentId);
  if (schedule.status !== 'Draft') throw new AppError(409, `Only a draft can be marked ready; this schedule is ${schedule.status}`);
  const issues = await validate(student, term, schedule);
  if (hasBlockingIssues(issues)) throw blockingError(issues);

  const updated = await moveSchedule(schedule, 'Draft', { $set: { status: 'Ready for Student Review' } });
  if (!updated) throw new AppError(409, CHANGED_MESSAGE);
  await StudentWorkflowEvent.create({ studentId: student._id, termId: term._id, scope: 'validation', state: 'Valid' });
  await notify(student._id, 'Your schedule is ready for your review. You can view it and request a slot change before it is processed.', { email: 'Your schedule is ready for review' });
  return respond(res, student, term, updated);
};

// PATCH /api/advising-schedules/:studentId/process (req 81): revalidates and checks pending work right before finalizing
export const processSchedule = async (req, res) => {
  const { student, term, schedule } = await loadSchedule(req.user, req.params.studentId);
  if (schedule.status === 'Processed') throw new AppError(409, 'This schedule is already processed');
  // Req 81: the student reviews the completed schedule (req 80) before it becomes final
  if (schedule.status !== 'Ready for Student Review') throw new AppError(409, 'Mark the schedule Ready for Student Review before processing it');
  const [issues, blockers] = await Promise.all([validate(student, term, schedule), loadProcessBlockers(student, term)]);
  if (hasBlockingIssues(issues)) throw blockingError(issues);
  if (blockers.length) {
    throw new AppError(409, `The schedule cannot be processed yet: ${blockers.join('; ')}`, {
      code: 'PROCESS_BLOCKED', details: blockers.map((message) => ({ path: 'process', message })),
    });
  }

  const updated = await moveSchedule(schedule, 'Ready for Student Review', { $set: { status: 'Processed' } });
  if (!updated) throw new AppError(409, CHANGED_MESSAGE);
  // Req 81: a slot-change request sent while this was being processed wins, so the schedule goes back (section 7 compensation)
  if (await SlotChangeRequest.exists({ studentId: student._id, termId: term._id, status: 'Pending' })) {
    await StudentSchedule.updateOne({ _id: updated._id, status: 'Processed' }, { $set: { status: 'Ready for Student Review' } });
    throw new AppError(409, 'A slot-change request arrived while the schedule was being processed. Decide it first, then process the schedule', {
      code: 'PROCESS_BLOCKED',
    });
  }
  // Req 123: every processing is recorded automatically, with the next schedule version
  await recordScheduleActivity({ studentId: student._id, termId: term._id, action: 'Processed', staffId: req.user._id });
  await notify(student._id, 'Your schedule has been processed. You can now view and download your final schedule.', { email: 'Your schedule has been processed' });
  return respond(res, student, term, updated);
};

// PATCH /api/advising-schedules/:studentId/reopen (req 82): back to Draft, hidden from the student, with a reason
export const reopenSchedule = async (req, res) => {
  const { student, term, schedule } = await loadSchedule(req.user, req.params.studentId);
  if (schedule.status !== 'Processed') throw new AppError(409, 'Only a processed schedule can be reopened');

  const entry = { reason: req.body.reason, reopenedBy: req.user._id, reopenedAt: new Date() };
  const updated = await StudentSchedule.findOneAndUpdate(
    { _id: schedule._id, status: 'Processed' },
    { $set: { status: 'Draft' }, $push: { reopenHistory: entry } },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) throw new AppError(409, 'This schedule is no longer processed');
  // Written after the update so the workflow status shows Reopened (section 8)
  await StudentWorkflowEvent.create({ studentId: student._id, termId: term._id, scope: 'scheduleLifecycle', state: 'Reopened' });
  // Req 123: every reopening is recorded automatically, with its reason
  await recordScheduleActivity({ studentId: student._id, termId: term._id, action: 'Reopened', staffId: req.user._id, reason: entry.reason });
  await notify(student._id, `Your processed schedule was reopened for changes: ${entry.reason}`, { email: 'Your schedule was reopened' });
  return respond(res, student, term, updated);
};
