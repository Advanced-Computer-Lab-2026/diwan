import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import CourseOffering from '../models/course-offering.js';
import ExitExamRequest from '../models/exit-exam-request.js';
import Student from '../models/student.js';
import AppError from '../utils/app-error.js';
import { exitExamRecord, nextTerms } from '../utils/exit-exam.js';
import { notifyExitExamRequested } from '../utils/notifications.js';
import { notify } from '../utils/notify.js';

const courseDto = (course) => ({ id: String(course._id), code: course.code, name: course.name, creditHours: course.creditHours });
const PAGE_SIZE = 25;

const exitExamRequestDto = (request) => ({
  id: String(request._id),
  student: { studentId: request.studentId.studentId, fullName: request.studentId.fullName },
  course: courseDto(request.courseId),
  reason: request.reason,
  status: request.status,
  requestedBy: request.requestedBy.fullName,
  createdAt: request.createdAt,
  // Req 109
  decidedBy: request.decidedBy?.fullName ?? null,
  decidedAt: request.decidedAt,
  responseNote: request.responseNote,
});

const populateRequest = (query) => query
  .populate('studentId', 'studentId fullName')
  .populate('courseId', 'code name creditHours')
  .populate('requestedBy', 'fullName')
  .populate('decidedBy', 'fullName');

// Req 108: only the student's assigned Advisor
const loadAssignedStudent = async (user, studentId) => {
  const student = await Student.findOne({ studentId, studentType: 'Advising' }).select('studentId fullName advisorId').lean();
  if (!student) throw new AppError(404, 'Advising student not found');
  if (String(student.advisorId) !== String(user._id)) throw new AppError(403, 'This student is assigned to another advisor');
  return student;
};

// Req 108: everything the rule needs, worked out on the server
const loadEligibility = async (student) => {
  const records = await AcademicRecord.find({ studentId: student._id })
    .populate('courseId', 'code name creditHours')
    .lean();
  const record = exitExamRecord(records);
  if (!record) {
    return { course: null, offeredIn: [], blockingReason: 'An exit exam needs exactly one remaining failed course, and this student does not have that.' };
  }
  const course = record.courseId;
  const terms = nextTerms(await AcademicTerm.find().select('season academicYear termStart').lean());
  const offerings = await CourseOffering.find({ courseId: course._id, termId: { $in: terms.map(({ _id }) => _id) }, isPublished: true })
    .populate('termId', 'season academicYear')
    .lean();
  const offeredIn = offerings.map(({ termId }) => `${termId.season} ${termId.academicYear}`);
  const blockingReason = offeredIn.length > 0
    ? `${course.code} is offered in ${offeredIn.join(', ')}, so it can be repeated before graduation.`
    : null;
  return { course, offeredIn, blockingReason };
};

// Req 108: what the Advisor's form shows
export const getExitExamOptions = async (req, res) => {
  const student = await loadAssignedStudent(req.user, req.validated.studentId);
  const { course, offeredIn, blockingReason } = await loadEligibility(student);
  // Req 108-109: the newest request, whatever its status, so the form can show its decision
  const latest = await populateRequest(ExitExamRequest.findOne({ studentId: student._id }).sort({ createdAt: -1 })).lean();  
  return res.json({
    options: {
      student: { studentId: student.studentId, fullName: student.fullName },
      course: course && courseDto(course),
      offeredIn,
      blockingReason,
      latestRequest: latest && exitExamRequestDto(latest),    
    },
  });
};

// Req 108: the rule is checked again here, never trusted from the form
export const createExitExamRequest = async (req, res) => {
  const { studentId, courseId, reason } = req.body;
  const student = await loadAssignedStudent(req.user, studentId);
  const { course, blockingReason } = await loadEligibility(student);
  if (blockingReason) throw new AppError(409, blockingReason);
  if (String(course._id) !== courseId) throw new AppError(409, "The student's remaining failed course has changed. Reload the form.");
    // Req 109: an approved exit exam already covers the course
  if (await ExitExamRequest.exists({ studentId: student._id, status: 'Approved' })) {
    throw new AppError(409, 'This student already has an approved exit exam');
  }

  let request;
  try {
    request = await ExitExamRequest.create({ studentId: student._id, courseId: course._id, requestedBy: req.user._id, reason });
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, 'This student already has a pending exit-exam request');
    throw error;
  }
  const created = await populateRequest(ExitExamRequest.findById(request._id)).lean();
  // Req 120: every Coordinator is told a decision is needed
  await notifyExitExamRequested({ student, advisor: req.user, courseCode: course.code, link: `/exit-exam-requests/${request._id}` });
  return res.status(201).json({ request: exitExamRequestDto(created) });
};

// Req 109: the Coordinator's list, newest first
export const listExitExamRequests = async (req, res) => {
  const { q, status, page } = req.validated;
  const filter = {};
  if (status) filter.status = status;
  if (q) {
    const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.studentId = { $in: await Student.find({ studentId: pattern }).distinct('_id') };
  }
  const [items, total] = await Promise.all([
    populateRequest(ExitExamRequest.find(filter).sort({ createdAt: -1, _id: 1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE)).lean(),
    ExitExamRequest.countDocuments(filter),
  ]);
  return res.json({ items: items.map(exitExamRequestDto), total, page, pageSize: PAGE_SIZE });
};

// Req 109: one request, to decide it
export const getExitExamRequest = async (req, res) => {
  const request = await populateRequest(ExitExamRequest.findById(req.validated.id)).lean();
  if (!request) throw new AppError(404, 'Exit-exam request not found');
  return res.json({ request: exitExamRequestDto(request) });
};

// Req 109: approve or reject with a note. Approval checks the rule again first.
export const decideExitExamRequest = async (req, res) => {
  const { decision, responseNote } = req.body;
  const existing = await ExitExamRequest.findById(req.params.id).select('studentId courseId status').lean();
  if (!existing) throw new AppError(404, 'Exit-exam request not found');
  if (existing.status !== 'Pending') throw new AppError(409, 'This request has already been decided');

  if (decision === 'Approved') {
    const student = await Student.findById(existing.studentId).select('studentId fullName').lean();
    const { course, blockingReason } = await loadEligibility(student);
    if (blockingReason) throw new AppError(409, `Cannot approve: ${blockingReason}`);
    if (String(course._id) !== String(existing.courseId)) {
      throw new AppError(409, "Cannot approve: the student's remaining failed course has changed.");
    }
  }

  const decided = await ExitExamRequest.findOneAndUpdate(
    { _id: req.params.id, status: 'Pending' },
    { $set: { status: decision, responseNote, decidedBy: req.user._id, decidedAt: new Date() } },
    { returnDocument: 'after' },
  );
  if (!decided) throw new AppError(409, 'This request has already been decided');

  const request = await populateRequest(ExitExamRequest.findById(decided._id)).lean();
  // Req 117: the student is told about the decision
  await notify(decided.studentId, `Your exit-exam request for ${request.course?.code ?? request.courseId.code} was ${decision.toLowerCase()}.`);
  return res.json({ request: exitExamRequestDto(request) });
};

// Req 115: the logged-in advising student's own requests, newest first
export const getMyExitExamRequests = async (req, res) => {
  if (req.user.studentType !== 'Advising') throw new AppError(403, 'Exit exams are only for advising students');
  const items = await populateRequest(ExitExamRequest.find({ studentId: req.user._id }).sort({ createdAt: -1, _id: 1 })).lean();
  return res.json({ items: items.map(exitExamRequestDto) });
};