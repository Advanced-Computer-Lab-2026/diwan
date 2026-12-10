import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import Coordinator from '../models/coordinator.js';
import Course from '../models/course.js';
import MajorChangeRequest from '../models/major-change-request.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import AppError from '../utils/app-error.js';
import {
  approvalBlocker,
  approvalUpdate,
  compareMajors,
  LAST_SWITCH_SEMESTER,
  MAJORS,
  majorChangeMessages,
  passedCourseIds,
  requestBlocker,
} from '../utils/major-change.js';
import { notify } from '../utils/notify.js';
import { pickCurrentTerm } from '../utils/schedule-view.js';

const PAGE_SIZE = 25;
const STUDENT_FIELDS = 'studentId fullName email studentType major currentSemester';
const MY_REQUESTS_PAGE = '/my-major-change-requests';

// List and detail responses use the same shape
const majorChangeRequestDto = (request) => ({
  id: String(request._id),
  student: {
    studentId: request.studentId.studentId,
    fullName: request.studentId.fullName,
    email: request.studentId.email,
    studentType: request.studentId.studentType,
    major: request.studentId.major ?? null,
    currentSemester: request.studentId.currentSemester,
  },
  fromMajor: request.fromMajor ?? null,
  toMajor: request.toMajor,
  reason: request.reason,
  status: request.status,
  responseNote: request.responseNote,
  decidedBy: request.decidedBy?.fullName ?? null,
  decidedAt: request.decidedAt,
  createdAt: request.createdAt,
});

const populateRequest = (query) => query
  .populate('studentId', STUDENT_FIELDS)
  .populate('decidedBy', 'fullName');

// What the comparison needs: every course with its study plans, and what the student passed
const loadComparisonInput = async (student) => {
  const [courses, records] = await Promise.all([
    Course.find().select('code name creditHours studyPlan').lean(),
    AcademicRecord.find({ studentId: student._id }).select('courseId result').lean(),
  ]);
  const passedIds = passedCourseIds({ records, courses, major: student.major, currentSemester: student.currentSemester });
  return { courses, passedIds };
};

// Sprint 3 decision: any schedule in the current term (draft, in review or processed) was built for the old major
const hasScheduleThisTerm = async (student) => {
  const term = pickCurrentTerm(await AcademicTerm.find().select('termStart termEnd').lean());
  return term ? Boolean(await StudentSchedule.exists({ studentId: student._id, termId: term._id })) : false;
};

const requestPage = (request) => `/major-change-requests/${request._id}`;

// Every active Coordinator is told a decision is needed (needs action, so also emailed)
const notifyCoordinators = async (student, request) => {
  const { subject, message } = majorChangeMessages.requested({ student, fromMajor: request.fromMajor, toMajor: request.toMajor });
  const coordinators = await Coordinator.find({ isActive: true }).select('_id').lean();
  await Promise.all(coordinators.map(({ _id }) => notify(_id, message, { email: subject, link: requestPage(request) })));
};

// Sprint 3: the student's comparison for every major they could move to, and their own requests
export const getMyMajorChangeRequests = async (req, res) => {
  const student = req.user;
  const [{ courses, passedIds }, scheduled, items] = await Promise.all([
    loadComparisonInput(student),
    hasScheduleThisTerm(student),
    populateRequest(MajorChangeRequest.find({ studentId: student._id }).sort({ createdAt: -1, _id: 1 })).lean(),
  ]);
  const targets = MAJORS.filter((major) => major !== student.major).map((toMajor) => ({
    major: toMajor,
    blocker: requestBlocker({ student, toMajor }),
    comparison: compareMajors({ courses, passedIds, fromMajor: student.major ?? null, toMajor }),
  }));
  return res.json({
    options: {
      student: {
        studentId: student.studentId,
        fullName: student.fullName,
        studentType: student.studentType,
        major: student.major ?? null,
        currentSemester: student.currentSemester,
      },
      lastSwitchSemester: LAST_SWITCH_SEMESTER,
      hasScheduleThisTerm: scheduled,
      targets,
    },
    items: items.map(majorChangeRequestDto),
  });
};

// Sprint 3: the rule is checked here, never trusted from the form
export const createMajorChangeRequest = async (req, res) => {
  const student = req.user;
  const { toMajor, reason } = req.body;
  const blocker = requestBlocker({ student, toMajor });
  if (blocker) throw new AppError(409, blocker);

  let request;
  await MajorChangeRequest.init(); // Concurrent first writes rely on the unique pending-request index.
  try {
    request = await MajorChangeRequest.create({ studentId: student._id, fromMajor: student.major ?? null, toMajor, reason });
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, 'You already have a pending major-change request');
    throw error;
  }
  await notifyCoordinators(student, request);
  const created = await populateRequest(MajorChangeRequest.findById(request._id)).lean();
  return res.status(201).json({ request: majorChangeRequestDto(created) });
};

// Sprint 3: only the owner, only while pending
export const withdrawMajorChangeRequest = async (req, res) => {
  const withdrawn = await MajorChangeRequest.findOneAndUpdate(
    { _id: req.validated.id, studentId: req.user._id, status: 'Pending' },
    { $set: { status: 'Withdrawn' } },
    { returnDocument: 'after' },
  );
  if (!withdrawn) throw new AppError(409, 'Only your own pending requests can be withdrawn');
  const request = await populateRequest(MajorChangeRequest.findById(withdrawn._id)).lean();
  return res.json({ request: majorChangeRequestDto(request) });
};

// Sprint 3: the Coordinator's list, newest first
export const listMajorChangeRequests = async (req, res) => {
  const { q, status, page } = req.validated;
  const filter = {};
  if (status) filter.status = status;
  if (q) {
    const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.studentId = { $in: await Student.find({ $or: [{ studentId: pattern }, { fullName: pattern }] }).distinct('_id') };
  }
  const [items, total] = await Promise.all([
    populateRequest(MajorChangeRequest.find(filter).sort({ createdAt: -1, _id: 1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE)).lean(),
    MajorChangeRequest.countDocuments(filter),
  ]);
  return res.json({ items: items.map(majorChangeRequestDto), total, page, pageSize: PAGE_SIZE });
};

// Sprint 3: one request, with the comparison and whether it can be approved right now
export const getMajorChangeRequest = async (req, res) => {
  const request = await populateRequest(MajorChangeRequest.findById(req.validated.id)).lean();
  if (!request) throw new AppError(404, 'Major-change request not found');
  const student = request.studentId;
  // The comparison is from the major the student had when they asked
  const { courses, passedIds } = await loadComparisonInput({ ...student, major: request.fromMajor });
  const blocker = request.status === 'Pending'
    ? approvalBlocker({ student, request, hasScheduleThisTerm: await hasScheduleThisTerm(student) })
    : null;
  return res.json({
    request: majorChangeRequestDto(request),
    comparison: compareMajors({ courses, passedIds, fromMajor: request.fromMajor ?? null, toMajor: request.toMajor }),
    approvalBlocker: blocker,
  });
};

// Sprint 3: approve or reject with a note. Only the first decision wins, and approval checks the rules again.
export const decideMajorChangeRequest = async (req, res) => {
  const { decision, responseNote = '' } = req.body;
  const existing = await MajorChangeRequest.findById(req.params.id).lean();
  if (!existing) throw new AppError(404, 'Major-change request not found');
  if (existing.status !== 'Pending') throw new AppError(409, 'This request is no longer pending');

  if (decision === 'Approved') {
    const student = await Student.findById(existing.studentId).select(STUDENT_FIELDS).lean();
    if (!student) throw new AppError(404, 'Student not found');
    const blocker = approvalBlocker({ student, request: existing, hasScheduleThisTerm: await hasScheduleThisTerm(student) });
    if (blocker) throw new AppError(409, `Cannot approve: ${blocker}`);
  }

  const claimed = await MajorChangeRequest.findOneAndUpdate(
    { _id: existing._id, status: 'Pending' },
    { $set: { status: decision, responseNote, decidedBy: req.user._id, decidedAt: new Date() } },
    { returnDocument: 'after' },
  );
  if (!claimed) throw new AppError(409, 'This request is no longer pending');

  if (decision === 'Approved') {
    // Only if the major is still the one the request was made from (and, for a switch, the semester still allows it)
    const filter = { _id: existing.studentId, major: existing.fromMajor ?? null };
    if (existing.fromMajor) filter.currentSemester = { $lte: LAST_SWITCH_SEMESTER };
    const updated = await Student.findOneAndUpdate(filter, approvalUpdate(existing), { returnDocument: 'after' });
    if (!updated) {
      // Compensate: put the request back so it can be decided again
      await MajorChangeRequest.updateOne(
        { _id: existing._id, status: 'Approved' },
        { $set: { status: 'Pending', responseNote: '', decidedBy: null, decidedAt: null } },
      );
      throw new AppError(409, "Cannot approve: the student's major or semester changed. Reload the request.");
    }
  }

  // The student hears the decision on their own request (important, so also emailed)
  const { subject, message } = majorChangeMessages.decided({ decision, fromMajor: existing.fromMajor, toMajor: existing.toMajor, responseNote });
  await notify(existing.studentId, message, { email: subject, link: MY_REQUESTS_PAGE });

  const request = await populateRequest(MajorChangeRequest.findById(existing._id)).lean();
  return res.json({ request: majorChangeRequestDto(request) });
};
