import AcademicTerm from '../models/academic-term.js';
import Advisor from '../models/advisor.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import MandatoryCourseRemoval from '../models/mandatory-course-removal.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import AppError from '../utils/app-error.js';
import { loadMandatoryCourses, removalReasonIssue } from '../utils/mandatory-course-removals.js';
import { notifyMandatoryRemovalRequested } from '../utils/notifications.js';
import { advisingTerm } from '../utils/scheduling-preferences.js';
import { releaseSeats } from '../utils/seats.js';
import { isDeadlineOpen } from '../validators/catalogue-validators.js';

const PAGE_SIZE = 25;
const DAY_MS = 86400000;

const populateRemoval = (query) => query
  .populate('studentId', 'studentId fullName email')
  .populate('courseId', 'code name creditHours')
  .populate('requestedBy', 'fullName email')
  .populate('decidedBy', 'fullName');

// List and detail responses use the same shape
const mandatoryCourseRemovalDto = (removal) => ({
  id: String(removal._id),
  student: {
    studentId: removal.studentId.studentId,
    fullName: removal.studentId.fullName,
    email: removal.studentId.email,
  },
  course: {
    id: String(removal.courseId._id),
    code: removal.courseId.code,
    name: removal.courseId.name,
    creditHours: removal.courseId.creditHours,
  },
  requestedBy: {
    id: String(removal.requestedBy._id),
    fullName: removal.requestedBy.fullName,
    email: removal.requestedBy.email,
  },
  reason: removal.reason,
  note: removal.note,
  status: removal.status,
  responseNote: removal.responseNote,
  decidedBy: removal.decidedBy?.fullName ?? null,
  decidedAt: removal.decidedAt,
  createdAt: removal.createdAt,
  updatedAt: removal.updatedAt,
});

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Req 64: only the student's assigned Advisor, before the advising deadline
export const createMandatoryCourseRemoval = async (req, res) => {
  const { studentId, courseId, reason, note } = req.body;
  const student = await Student.findOne({ studentId, studentType: 'Advising' }).select('major completedHours advisorId').lean();
  if (!student) throw new AppError(404, 'Advising student not found');
  if (String(student.advisorId) !== String(req.user._id)) {
    throw new AppError(403, 'This student is assigned to another advisor');
  }
  const term = await advisingTerm();
  if (!term || !isDeadlineOpen(term.advisingDeadline)) throw new AppError(409, 'The advising period is closed');

  const mandatoryCourses = await loadMandatoryCourses(student, term);
  if (!mandatoryCourses.some(({ course }) => course.id === courseId)) {
    throw new AppError(409, 'This course is not on the student\'s mandatory list');
  }
  const issue = removalReasonIssue({
    reason,
    completedHours: student.completedHours,
    failedCourseCount: mandatoryCourses.filter((candidate) => candidate.reason === 'failed').length,
  });
  if (issue) throw new AppError(409, issue);

  let removal;
  try {
    removal = await MandatoryCourseRemoval.create({
      studentId: student._id, termId: term._id, courseId, requestedBy: req.user._id, reason, note,
    });
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, 'A removal request for this course already exists');
    throw error;
  }
  await StudentWorkflowEvent.create({
    studentId: student._id, termId: term._id, scope: 'approval', referenceId: String(removal._id), state: 'Pending',
  });
  const created = await populateRemoval(MandatoryCourseRemoval.findById(removal._id)).lean();
  // Req 120: every Coordinator is told a decision is needed
  await notifyMandatoryRemovalRequested({
    student, advisor: req.user, courseCode: created.courseId.code, link: `/mandatory-course-removals/${removal._id}`,
  });
  return res.status(201).json({ removal: mandatoryCourseRemovalDto(created) });
};

// Req 65-67
export const listMandatoryCourseRemovals = async (req, res) => {
  const { q, status, advisor, from, to, page } = req.validated;
  const filter = {};
  if (status) filter.status = status;
  if (advisor) filter.requestedBy = advisor;
  // Req 67: the "to" day is included
  if (from || to) {
    filter.createdAt = { ...(from && { $gte: from }), ...(to && { $lt: new Date(to.getTime() + DAY_MS) }) };
  }
  if (q) {
    const pattern = new RegExp(escapeRegex(q), 'i');
    const [studentIds, courseIds, advisorIds] = await Promise.all([
      Student.find({ studentId: pattern }).distinct('_id'),
      Course.find({ code: pattern }).distinct('_id'),
      Advisor.find({ $or: [{ fullName: pattern }, { email: pattern }] }).distinct('_id'),
    ]);
    filter.$or = [{ studentId: { $in: studentIds } }, { courseId: { $in: courseIds } }, { requestedBy: { $in: advisorIds } }];
  }

  const [items, total, advisors] = await Promise.all([
    populateRemoval(MandatoryCourseRemoval.find(filter).sort({ createdAt: -1, _id: 1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE)).lean(),
    MandatoryCourseRemoval.countDocuments(filter),
    Advisor.find().select('fullName').sort({ fullName: 1 }).lean(),
  ]);
  return res.json({
    items: items.map(mandatoryCourseRemovalDto),
    total,
    page,
    pageSize: PAGE_SIZE,
    filterOptions: { advisors: advisors.map(({ _id, fullName }) => ({ id: String(_id), fullName })) },
  });
};

// Req 68
export const getMandatoryCourseRemoval = async (req, res) => {
  const removal = await populateRemoval(MandatoryCourseRemoval.findById(req.validated.id)).lean();
  if (!removal) throw new AppError(404, 'Removal request not found');
  return res.json({ removal: mandatoryCourseRemovalDto(removal) });
};

// Req 69: takes the course and its assigned slots out of any unprocessed schedule, and gives back their seats
const removeCourseFromSchedule = async ({ studentId, termId, courseId }) => {
  const offeringIds = await CourseOffering.find({ termId, courseId }).distinct('_id');
  const courseSlotIds = await Slot.find({ offeringId: { $in: offeringIds } }).distinct('_id');
  const before = await StudentSchedule.findOneAndUpdate(
    { studentId, termId, status: { $ne: 'Processed' } },
    { $pull: { courseIds: courseId, slotIds: { $in: courseSlotIds } } },
    { returnDocument: 'before' },
  ).lean();
  const courseSlots = new Set(courseSlotIds.map(String));
  await releaseSeats((before?.slotIds ?? []).filter((id) => courseSlots.has(String(id))));
};

// Req 69: only the first decision on a pending request succeeds
export const decideMandatoryCourseRemoval = async (req, res) => {
  const { decision, responseNote } = req.body;
  const existing = await MandatoryCourseRemoval.findById(req.params.id).select('termId').lean();
  if (!existing) throw new AppError(404, 'Removal request not found');
  const term = await AcademicTerm.findById(existing.termId).select('advisingDeadline').lean();
  if (!term || !isDeadlineOpen(term.advisingDeadline)) throw new AppError(409, 'The advising period is closed');

  const pending = {
    status: 'Pending', responseNote: '', decidedBy: null, decidedAt: null,
  };
  const removal = await MandatoryCourseRemoval.findOneAndUpdate(
    { _id: req.params.id, status: 'Pending' },
    { $set: { status: decision, responseNote, decidedBy: req.user._id, decidedAt: new Date() } },
    { returnDocument: 'after' },
  ).lean();
  if (!removal) throw new AppError(409, 'This request is no longer pending');

  if (decision === 'Approved') {
    try {
      await removeCourseFromSchedule(removal);
    } catch (error) {
      await MandatoryCourseRemoval.updateOne({ _id: removal._id }, { $set: pending });
      throw error;
    }
  }
  await StudentWorkflowEvent.create({
    studentId: removal.studentId, termId: removal.termId, scope: 'approval', referenceId: String(removal._id), state: 'Resolved',
  });
  const decided = await populateRemoval(MandatoryCourseRemoval.findById(removal._id)).lean();
  return res.json({ removal: mandatoryCourseRemovalDto(decided) });
};
